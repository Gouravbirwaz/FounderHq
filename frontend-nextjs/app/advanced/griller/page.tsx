"use client";
import React, { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { ToastProvider, toast } from "@/components/ui/Toast";
import { apiFetch, API_URL } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import {
    Send, ChevronRight, Trophy, RefreshCw, Ban,
    ArrowLeft, CheckCircle2, XCircle, Users, Info, Mic, MicOff,
    TrendingUp, Briefcase, Target, AlertTriangle, Volume2, VolumeX, Square,
    MessageSquare, FileText, PhoneOff, MoreHorizontal, AudioLines, Copy, Play
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

// ─── Design Tokens — Matte Charcoal + Lime Volt (matched to mobile AppTheme) ─
const T = {
    // Base
    bg:           "var(--surface-0, #0C0D0E)",
    surface:      "var(--surface-1, #16181A)",
    card:         "var(--card-bg, #16181A)",
    cardHover:    "var(--surface-2, #1F2225)",
    elevated:     "var(--surface-3, #26292D)",

    // Accent
    gold:         "var(--accent-violet, #D5EC5C)",
    cta:          "var(--accent-cta, #D5EC5C)",
    contrast:     "var(--accent-contrast, #0C0D0E)",
    goldMuted:    "var(--accent-soft, rgba(213,236,92,0.14))",
    goldBorder:   "var(--accent-border, rgba(213,236,92,0.34))",
    goldGlow:     "var(--accent-soft, rgba(213,236,92,0.08))",

    // Status
    green:        "#4ADE80",
    greenMuted:   "rgba(74,222,128,0.08)",
    greenBorder:  "rgba(74,222,128,0.24)",
    red:          "#F87171",
    redMuted:     "rgba(248,113,113,0.08)",
    redBorder:    "rgba(248,113,113,0.24)",
    amber:        "#F59E0B",
    amberMuted:   "rgba(245,158,11,0.08)",
    amberBorder:  "rgba(245,158,11,0.24)",

    // Typography
    text:         "var(--text-primary, #F4F5F6)",
    textSecond:   "var(--text-secondary, #A0A5AC)",
    textDim:      "var(--text-tertiary, #6B7077)",
    textGhost:    "var(--border-hover, #383C42)",

    // Borders
    border:       "var(--border-subtle, #1E2024)",
    borderMid:    "var(--border-default, #26292D)",
    borderStrong: "var(--border-hover, #383C42)",
};

// Judge color identities — each maps to a distinct investment archetype
const JUDGE_COLORS: Record<string, { accent: string; muted: string; border: string; label: string }> = {
    vikram: { accent: "#D5EC5C", muted: "rgba(213,236,92,0.08)", border: "rgba(213,236,92,0.24)", label: "METRICS" },
    garry:  { accent: "#4ADE80", muted: "rgba(74,222,128,0.08)", border: "rgba(74,222,128,0.24)", label: "PRODUCT" },
    aarav:  { accent: "#fb923c", muted: "rgba(251,146,60,0.08)",  border: "rgba(251,146,60,0.22)", label: "VISION" },
};

interface TermSheet {
    amount: number;
    post_money_val: number;
    equity_dilution: number;
    instrument: string;
    conditions: string;
}

interface JudgeMeta {
    id: string;
    name: string;
    title: string;
    firm: string;
    specialty: string;
    focus: string[];
    avatar: string;
    shortDesc: string;
    initials: string;
}

const JUDGES: Record<string, JudgeMeta> = {
    vikram: {
        id: "vikram",
        name: "Vikram Malhotra",
        title: "Managing Director",
        firm: "Apex Ventures",
        specialty: "Business Metrics",
        focus: ["Unit Economics", "CAC / LTV", "Retention", "Payback Period"],
        avatar: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&q=80&w=200",
        shortDesc: "Scrutinises margins, cohort data, and capital efficiency above all else.",
        initials: "VM",
    },
    garry: {
        id: "garry",
        name: "Garry Tan",
        title: "President & Partner",
        firm: "Initiative Capital",
        specialty: "Product & PMF",
        focus: ["Shipping Velocity", "Organic Growth", "Technical Moat", "NPS"],
        avatar: "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&q=80&w=200",
        shortDesc: "Obsessed with product depth, viral loops, and builder momentum.",
        initials: "GT",
    },
    aarav: {
        id: "aarav",
        name: "Aarav Sharma",
        title: "Syndicate Lead",
        firm: "Ganga Angels",
        specialty: "Vision & TAM",
        focus: ["Founder Story", "Market Size", "Long-term Vision", "Why Now"],
        avatar: "https://images.unsplash.com/photo-1542909168-82c3e7fdca5c?auto=format&fit=crop&q=80&w=200",
        shortDesc: "Searches for extraordinary conviction, massive addressable scale, and grit.",
        initials: "AS",
    }
};

interface DialogEntry {
    speaker: "judge" | "founder";
    text: string;
}

interface FeedMessage {
    id: string;
    speaker: "judge" | "founder";
    judgeId?: string;
    text: string;
    timestamp: string;
    isVoice?: boolean;
    round?: number;
}

function formatNowTime(): string {
    return new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

export default function VCPitchGriller() {
    const router = useRouter();
    const { user } = useAuth();
    const [mounted, setMounted] = useState(false);
    const [stage, setStage] = useState<"setup" | "grilling" | "verdict">("setup");

    // Setup
    const [startupName, setStartupName] = useState("");
    const [industry, setIndustry] = useState("");
    const [elevatorPitch, setElevatorPitch] = useState("");

    // Session
    const [sessionId, setSessionId] = useState("");
    const [isTyping, setIsTyping] = useState(false);
    const [userResponse, setUserResponse] = useState("");
    const [roundNumber, setRoundNumber] = useState(1);

    // Judge state
    const [judgeScores, setJudgeScores] = useState<Record<string, number>>({ vikram: 50, garry: 50, aarav: 50 });
    const [judgeStatus, setJudgeStatus] = useState<Record<string, string>>({ vikram: "active", garry: "active", aarav: "active" });
    const [activeSpeaker, setActiveSpeaker] = useState<string>("vikram");
    const [judgeDialogs, setJudgeDialogs] = useState<Record<string, DialogEntry[]>>({
        vikram: [], garry: [], aarav: []
    });
    const [feedMessages, setFeedMessages] = useState<FeedMessage[]>([]);
    const [panelTab, setPanelTab] = useState<"chat" | "transcript">("chat");
    const [showDockMenu, setShowDockMenu] = useState(false);

    // Verdict
    const [verdict, setVerdict] = useState<"ACCEPTED" | "REJECTED" | "">("");
    const [judgesVerdictData, setJudgesVerdictData] = useState<any[]>([]);
    const [combinedTermSheet, setCombinedTermSheet] = useState<TermSheet | null>(null);
    const [evaluations, setEvaluations] = useState<any[]>([]);
    const [report, setReport] = useState<any>(null);
    const [reportTab, setReportTab] = useState<string>("timeline");

    const inputRef = useRef<HTMLInputElement>(null);
    const chatScrollRef = useRef<HTMLDivElement>(null);
    const wasVoiceInputRef = useRef(false);

    // Voice I/O state (Instant Web Speech + Whisper STT fallback; Prefetched Piper TTS + SpeechSynthesis fallback)
    const [voiceEnabled, setVoiceEnabled] = useState(true);
    const [autoSendVoice, setAutoSendVoice] = useState(true);
    const [speakingJudge, setSpeakingJudge] = useState<string | null>(null);
    const [recordingTarget, setRecordingTarget] = useState<"answer" | "pitch" | null>(null);
    const [recordingSeconds, setRecordingSeconds] = useState(0);
    const [transcribingTarget, setTranscribingTarget] = useState<"answer" | "pitch" | null>(null);

    const mediaRecorderRef = useRef<MediaRecorder | null>(null);
    const mediaStreamRef = useRef<MediaStream | null>(null);
    const audioChunksRef = useRef<Blob[]>([]);
    const speechRecRef = useRef<any>(null);
    const liveTranscriptRef = useRef<string>("");
    const baseTextBeforeRecordRef = useRef<string>("");
    const activeAudioRef = useRef<HTMLAudioElement | null>(null);
    const activeAudioUrlRef = useRef<string | null>(null);
    const speechQueueRef = useRef<Array<{ judgeId: string; text: string; urlPromise: Promise<string | null> }>>([]);
    const isSpeakingQueueRef = useRef(false);
    const voiceEnabledRef = useRef(true);
    const playbackGenRef = useRef(0);
    const ttsAbortRef = useRef<AbortController | null>(null);
    const ttsCacheRef = useRef<Map<string, string>>(new Map());
    const isSubmittingRef = useRef(false);
    const suppressAutoSendOnStopRef = useRef(false);
    const activeSpeakerRef = useRef("vikram");
    const sessionIdRef = useRef("");

    useEffect(() => { setMounted(true); }, []);

    useEffect(() => { activeSpeakerRef.current = activeSpeaker; }, [activeSpeaker]);
    useEffect(() => { sessionIdRef.current = sessionId; }, [sessionId]);

    useEffect(() => {
        voiceEnabledRef.current = voiceEnabled;
        if (!voiceEnabled) {
            stopJudgePlayback();
        }
    }, [voiceEnabled]);

    useEffect(() => {
        if (!recordingTarget) {
            setRecordingSeconds(0);
            return;
        }
        const timer = setInterval(() => setRecordingSeconds((s) => s + 1), 1000);
        return () => clearInterval(timer);
    }, [recordingTarget]);

    useEffect(() => {
        return () => {
            stopJudgePlayback();
            try { speechRecRef.current?.stop?.(); } catch { /* ignore */ }
            if (mediaStreamRef.current) {
                mediaStreamRef.current.getTracks().forEach((t) => t.stop());
            }
            ttsCacheRef.current.forEach((url) => URL.revokeObjectURL(url));
            ttsCacheRef.current.clear();
        };
    }, []);

    useEffect(() => {
        if (stage === "grilling" && inputRef.current) inputRef.current.focus();
    }, [activeSpeaker, stage]);

    useEffect(() => {
        if (chatScrollRef.current) {
            chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
        }
    }, [feedMessages, isTyping, panelTab]);

    function stopJudgePlayback() {
        playbackGenRef.current += 1;
        speechQueueRef.current = [];
        isSpeakingQueueRef.current = false;
        setSpeakingJudge(null);
        if (ttsAbortRef.current) {
            ttsAbortRef.current.abort();
            ttsAbortRef.current = null;
        }
        if (activeAudioRef.current) {
            activeAudioRef.current.onended = null;
            activeAudioRef.current.onerror = null;
            activeAudioRef.current.pause();
            activeAudioRef.current = null;
        }
        activeAudioUrlRef.current = null;
        if (typeof window !== "undefined" && "speechSynthesis" in window) {
            window.speechSynthesis.cancel();
        }
    }

    function speakWithBrowserFallback(judgeId: string, text: string, gen: number): Promise<void> {
        return new Promise((resolve) => {
            if (
                typeof window === "undefined" ||
                !("speechSynthesis" in window) ||
                !voiceEnabledRef.current ||
                playbackGenRef.current !== gen
            ) {
                resolve();
                return;
            }
            let settled = false;
            const finish = () => {
                if (settled) return;
                settled = true;
                clearTimeout(safetyTimer);
                resolve();
            };
            const utterance = new SpeechSynthesisUtterance(text);
            const voices = window.speechSynthesis.getVoices();
            const enVoice = voices.find((v) => v.lang.startsWith("en") && (judgeId === "aarav" ? v.lang.includes("GB") : v.lang.includes("US")))
                || voices.find((v) => v.lang.startsWith("en"));
            if (enVoice) utterance.voice = enVoice;
            utterance.rate = judgeId === "vikram" ? 1.04 : judgeId === "garry" ? 1.08 : 1.0;
            utterance.pitch = judgeId === "vikram" ? 0.90 : judgeId === "garry" ? 1.02 : 0.96;
            utterance.onend = finish;
            utterance.onerror = finish;
            // Guard against Chrome SpeechSynthesis occasionally dropping onend
            const estimatedMs = Math.max(4000, Math.min(25000, text.length * 85));
            const safetyTimer = setTimeout(finish, estimatedMs);
            window.speechSynthesis.speak(utterance);
        });
    }

    async function fetchJudgeAudioUrl(judgeId: string, text: string, gen: number, signal: AbortSignal): Promise<string | null> {
        const cleaned = text.trim().slice(0, 1800);
        if (!cleaned) return null;
        const cacheKey = `${judgeId}:${cleaned}`;
        const cachedUrl = ttsCacheRef.current.get(cacheKey);
        if (cachedUrl) return cachedUrl;

        const timeoutCtrl = new AbortController();
        const onParentAbort = () => timeoutCtrl.abort();
        signal.addEventListener("abort", onParentAbort, { once: true });
        const timer = setTimeout(() => timeoutCtrl.abort(), 3500);
        try {
            const token = typeof window !== "undefined" ? localStorage.getItem("auth_token") : null;
            const resp = await fetch(`${API_URL}/griller/audio/speak`, {
                method: "POST",
                signal: timeoutCtrl.signal,
                headers: {
                    "Content-Type": "application/json",
                    ...(token ? { Authorization: `Bearer ${token}` } : {}),
                },
                body: JSON.stringify({ text: cleaned, voice: judgeId }),
            });
            if (!resp.ok || playbackGenRef.current !== gen || !voiceEnabledRef.current) {
                return null;
            }
            const wavBlob = await resp.blob();
            if (playbackGenRef.current !== gen || !voiceEnabledRef.current || wavBlob.size < 64) {
                return null;
            }
            const url = URL.createObjectURL(wavBlob);
            if (ttsCacheRef.current.size >= 30) {
                const oldestKey = ttsCacheRef.current.keys().next().value;
                if (oldestKey) {
                    const oldUrl = ttsCacheRef.current.get(oldestKey);
                    if (oldUrl) URL.revokeObjectURL(oldUrl);
                    ttsCacheRef.current.delete(oldestKey);
                }
            }
            ttsCacheRef.current.set(cacheKey, url);
            return url;
        } catch {
            return null;
        } finally {
            clearTimeout(timer);
            signal.removeEventListener("abort", onParentAbort);
        }
    }

    async function drainSpeechQueue(gen: number) {
        if (isSpeakingQueueRef.current) return;
        isSpeakingQueueRef.current = true;
        try {
            while (
                speechQueueRef.current.length > 0 &&
                voiceEnabledRef.current &&
                playbackGenRef.current === gen
            ) {
                const next = speechQueueRef.current.shift();
                if (!next || !next.text.trim()) continue;
                setSpeakingJudge(next.judgeId);
                const audioUrl = await next.urlPromise;
                if (!voiceEnabledRef.current || playbackGenRef.current !== gen) break;

                if (!audioUrl) {
                    await speakWithBrowserFallback(next.judgeId, next.text, gen);
                    continue;
                }

                await new Promise<void>((resolve) => {
                    const audio = new Audio(audioUrl);
                    activeAudioRef.current = audio;
                    activeAudioUrlRef.current = audioUrl;
                    let settled = false;
                    const cleanup = () => {
                        if (settled) return;
                        settled = true;
                        if (activeAudioRef.current === audio) {
                            activeAudioRef.current = null;
                        }
                        if (activeAudioUrlRef.current === audioUrl) {
                            activeAudioUrlRef.current = null;
                        }
                        resolve();
                    };
                    audio.onended = cleanup;
                    audio.onerror = () => {
                        cleanup();
                    };
                    audio.play().catch(async () => {
                        cleanup();
                        await speakWithBrowserFallback(next.judgeId, next.text, gen);
                    });
                });
            }
        } finally {
            if (playbackGenRef.current === gen) {
                setSpeakingJudge(null);
            }
            isSpeakingQueueRef.current = false;
        }
    }

    function enqueueJudgeSpeech(items: Array<{ judgeId: string; text: string }>) {
        if (!voiceEnabledRef.current) return;
        const valid = items.filter((item) => item.text && item.text.trim().length > 0);
        if (valid.length === 0) return;
        const gen = playbackGenRef.current;
        if (!ttsAbortRef.current || ttsAbortRef.current.signal.aborted) {
            ttsAbortRef.current = new AbortController();
        }
        const signal = ttsAbortRef.current.signal;
        // Prefetch all queued utterances concurrently so judge transitions have zero audio gap
        const prepared = valid.map((item) => ({
            judgeId: item.judgeId,
            text: item.text,
            urlPromise: fetchJudgeAudioUrl(item.judgeId, item.text, gen, signal),
        }));
        speechQueueRef.current.push(...prepared);
        void drainSpeechQueue(gen);
    }

    if (!mounted) return null;

    const handlePrefillDemo = () => {
        setStartupName("EcoScale AI");
        setIndustry("CleanTech SaaS");
        setElevatorPitch("Automated carbon footprint analysis and compliance auditing platform for mid-sized supply chain corporations using live telemetry integrations.");
        toast("success", "Demo Loaded", "Startup case details prefilled.");
    };

    const handleStartGrilling = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!startupName.trim() || !industry.trim() || !elevatorPitch.trim()) {
            toast("error", "Incomplete Submission", "All fields are required to proceed.");
            return;
        }
        if (isSubmittingRef.current) return;
        isSubmittingRef.current = true;
        setIsTyping(true);
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 45000);
        try {
            const res = await apiFetch("/griller/start", {
                method: "POST",
                signal: controller.signal,
                body: JSON.stringify({
                    startup_name: startupName.trim(),
                    industry: industry.trim(),
                    elevator_pitch: elevatorPitch.trim()
                })
            });
            setSessionId(res.session_id);
            sessionIdRef.current = res.session_id;
            const speaker = res.active_speaker;
            setActiveSpeaker(speaker);
            activeSpeakerRef.current = speaker;
            setRoundNumber(1);
            const scores: Record<string, number> = {};
            const statuses: Record<string, string> = {};
            res.judges.forEach((j: any) => { scores[j.id] = j.score; statuses[j.id] = j.status; });
            setJudgeScores(scores);
            setJudgeStatus(statuses);
            setJudgeDialogs({
                vikram: speaker === "vikram" ? [{ speaker: "judge", text: res.first_question }] : [],
                garry:  speaker === "garry"  ? [{ speaker: "judge", text: res.first_question }] : [],
                aarav:  speaker === "aarav"  ? [{ speaker: "judge", text: res.first_question }] : [],
            });
            setFeedMessages([
                {
                    id: `init-${Date.now()}`,
                    speaker: "judge",
                    judgeId: speaker,
                    text: res.first_question,
                    timestamp: formatNowTime(),
                    round: 1,
                },
            ]);
            setPanelTab("chat");
            setShowDockMenu(false);
            setStage("grilling");
            toast("success", "Session Commenced", `${JUDGES[speaker].name} opens proceedings.`);
            enqueueJudgeSpeech([{ judgeId: speaker, text: res.first_question }]);
        } catch (err: any) {
            const msg = err?.name === "AbortError"
                ? "Session startup timed out. Please try again."
                : (err?.message || "Unable to initialise the panel session.");
            toast("error", "Session Failed", msg);
        } finally {
            clearTimeout(timeoutId);
            isSubmittingRef.current = false;
            setIsTyping(false);
        }
    };

    const submitAnswerText = async (rawAnswer: string, isVoice = false): Promise<boolean> => {
        const answer = rawAnswer.trim();
        const currentSessionId = sessionIdRef.current || sessionId;
        const speakerAtSend = activeSpeakerRef.current || activeSpeaker;
        if (!answer || !currentSessionId) return false;
        if (isSubmittingRef.current || isTyping) {
            setUserResponse(answer);
            toast("info", "Please Wait", "Previous response is still processing — your text is ready to send.");
            return false;
        }

        const voiceFlag = isVoice || wasVoiceInputRef.current;
        wasVoiceInputRef.current = false;
        const msgId = `f-${Date.now()}`;

        isSubmittingRef.current = true;
        stopJudgePlayback();
        setUserResponse("");
        setJudgeDialogs(prev => ({
            ...prev,
            [speakerAtSend]: [...prev[speakerAtSend], { speaker: "founder", text: answer }]
        }));
        setFeedMessages(prev => [
            ...prev,
            {
                id: msgId,
                speaker: "founder",
                text: answer,
                timestamp: formatNowTime(),
                isVoice: voiceFlag,
                round: roundNumber,
            },
        ]);
        setIsTyping(true);

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 50000);
        try {
            const res = await apiFetch(`/griller/${currentSessionId}/respond`, {
                method: "POST",
                signal: controller.signal,
                body: JSON.stringify({ message: answer })
            });
            const updatedScores: Record<string, number> = {};
            const updatedStatus: Record<string, string> = {};
            res.judges.forEach((j: any) => { updatedScores[j.id] = j.score; updatedStatus[j.id] = j.status; });
            setJudgeScores(updatedScores);
            setJudgeStatus(updatedStatus);
            if (res.is_completed) {
                setVerdict(res.verdict);
                setJudgesVerdictData(res.judges);
                setCombinedTermSheet(res.combined_term_sheet);
                setEvaluations(res.evaluations || []);
                setReport(res.report || null);
                setStage("verdict");
                toast("info", "Panel Adjourned", "The committee has reached a decision.");
            } else {
                const prevSpeaker = String(res.previous_speaker);
                const nextSpeaker = String(res.active_speaker);
                const nextRound = (res.current_question_index || 0) + 1;
                setJudgeDialogs(prev => {
                    const updated: Record<string, DialogEntry[]> = {
                        ...prev,
                        [prevSpeaker]: [...(prev[prevSpeaker] || []), { speaker: "judge" as const, text: res.previous_feedback }],
                    };
                    updated[nextSpeaker] = [
                        ...(updated[nextSpeaker] || []),
                        { speaker: "judge" as const, text: res.next_question },
                    ];
                    return updated;
                });
                const ts = formatNowTime();
                setFeedMessages(prev => {
                    const appended: FeedMessage[] = [];
                    if (res.previous_feedback) {
                        appended.push({
                            id: `fb-${Date.now()}-${prevSpeaker}`,
                            speaker: "judge",
                            judgeId: prevSpeaker,
                            text: res.previous_feedback,
                            timestamp: ts,
                            round: roundNumber,
                        });
                    }
                    if (res.next_question) {
                        appended.push({
                            id: `q-${Date.now()}-${nextSpeaker}`,
                            speaker: "judge",
                            judgeId: nextSpeaker,
                            text: res.next_question,
                            timestamp: ts,
                            round: nextRound,
                        });
                    }
                    return [...prev, ...appended];
                });
                setActiveSpeaker(nextSpeaker);
                activeSpeakerRef.current = nextSpeaker;
                setRoundNumber(nextRound);
                enqueueJudgeSpeech([
                    { judgeId: prevSpeaker, text: res.previous_feedback || "" },
                    { judgeId: nextSpeaker, text: res.next_question || "" },
                ]);
            }
            return true;
        } catch (err: any) {
            // Roll back optimistic bubble & restore input so the founder never loses their message
            setJudgeDialogs(prev => {
                const list = prev[speakerAtSend] || [];
                const idx = list.length - 1;
                if (idx >= 0 && list[idx].speaker === "founder" && list[idx].text === answer) {
                    return { ...prev, [speakerAtSend]: list.slice(0, idx) };
                }
                return prev;
            });
            setFeedMessages(prev => prev.filter(m => m.id !== msgId));
            setUserResponse((curr) => (curr.trim() ? curr : answer));
            const msg = err?.name === "AbortError"
                ? "Response timed out — your message is preserved, click Submit to retry."
                : (err?.message || "Unable to send response — your message is preserved.");
            toast("error", "Transmission Failed", msg);
            return false;
        } finally {
            clearTimeout(timeoutId);
            isSubmittingRef.current = false;
            setIsTyping(false);
        }
    };

    const handleSendAnswer = async (e: React.FormEvent) => {
        e.preventDefault();
        if (recordingTarget === "answer") {
            suppressAutoSendOnStopRef.current = true;
            try { speechRecRef.current?.stop?.(); } catch { /* ignore */ }
            if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
                mediaRecorderRef.current.stop();
            }
        }
        await submitAnswerText(userResponse);
    };

    const startOrStopRecording = async (target: "answer" | "pitch") => {
        if (recordingTarget === target && mediaRecorderRef.current) {
            try { speechRecRef.current?.stop?.(); } catch { /* ignore */ }
            if (mediaRecorderRef.current.state === "recording") {
                try { mediaRecorderRef.current.requestData(); } catch { /* ignore */ }
                mediaRecorderRef.current.stop();
            }
            return;
        }
        if (recordingTarget) return;

        if (typeof window === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
            toast("error", "Microphone Unsupported", "Audio recording is not supported in this browser.");
            return;
        }

        stopJudgePlayback();
        suppressAutoSendOnStopRef.current = false;
        liveTranscriptRef.current = "";
        baseTextBeforeRecordRef.current = target === "pitch" ? elevatorPitch.trim() : userResponse.trim();

        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            mediaStreamRef.current = stream;
            const preferredMime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"]
                .find((m) => MediaRecorder.isTypeSupported(m));
            const recorder = preferredMime ? new MediaRecorder(stream, { mimeType: preferredMime }) : new MediaRecorder(stream);
            audioChunksRef.current = [];

            // Run instant browser SpeechRecognition in parallel if supported for 0ms live transcription
            const SpeechRecCtor = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
            if (SpeechRecCtor) {
                try {
                    const rec = new SpeechRecCtor();
                    rec.continuous = true;
                    rec.interimResults = true;
                    rec.lang = "en-US";
                    let finalParts = "";
                    rec.onresult = (ev: any) => {
                        let interim = "";
                        for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
                            const chunk = ev.results[i][0]?.transcript || "";
                            if (ev.results[i].isFinal) {
                                finalParts = `${finalParts} ${chunk}`.trim();
                            } else {
                                interim = `${interim} ${chunk}`.trim();
                            }
                        }
                        const combined = `${finalParts} ${interim}`.trim();
                        liveTranscriptRef.current = combined;
                        const merged = baseTextBeforeRecordRef.current
                            ? `${baseTextBeforeRecordRef.current} ${combined}`.trim()
                            : combined;
                        if (target === "pitch") {
                            setElevatorPitch(merged);
                        } else {
                            setUserResponse(merged);
                        }
                    };
                    rec.onerror = () => {
                        // Browser speech unavailable or blocked; Whisper fallback will handle the recorded audio
                    };
                    rec.start();
                    speechRecRef.current = rec;
                } catch {
                    speechRecRef.current = null;
                }
            }

            recorder.ondataavailable = (ev) => {
                if (ev.data && ev.data.size > 0) {
                    audioChunksRef.current.push(ev.data);
                }
            };

            recorder.onstop = async () => {
                try { speechRecRef.current?.stop?.(); } catch { /* ignore */ }
                speechRecRef.current = null;
                stream.getTracks().forEach((t) => t.stop());
                mediaStreamRef.current = null;
                mediaRecorderRef.current = null;
                setRecordingTarget(null);

                // Give SpeechRecognition a brief tick to commit final chunk if it captured speech
                await new Promise((r) => setTimeout(r, 120));
                const suppressAuto = suppressAutoSendOnStopRef.current;
                suppressAutoSendOnStopRef.current = false;
                if (suppressAuto) {
                    audioChunksRef.current = [];
                    return;
                }
                const instantTranscript = liveTranscriptRef.current.trim();
                const mergedInstant = baseTextBeforeRecordRef.current
                    ? `${baseTextBeforeRecordRef.current} ${instantTranscript}`.trim()
                    : instantTranscript;

                if (instantTranscript) {
                    audioChunksRef.current = [];
                    if (target === "pitch") {
                        setElevatorPitch(mergedInstant);
                        toast("success", "Pitch Captured", `${instantTranscript.split(/\s+/).length} words transcribed.`);
                    } else if (autoSendVoice) {
                        await submitAnswerText(mergedInstant, true);
                    } else {
                        wasVoiceInputRef.current = true;
                        setUserResponse(mergedInstant);
                        inputRef.current?.focus();
                    }
                    return;
                }

                const mimeType = recorder.mimeType || "audio/webm";
                const ext = mimeType.includes("mp4") ? "mp4" : mimeType.includes("ogg") ? "ogg" : "webm";
                const blob = new Blob(audioChunksRef.current, { type: mimeType });
                audioChunksRef.current = [];
                if (blob.size < 250) {
                    toast("info", "Too Short", "Hold or speak a bit longer so your voice can be captured.");
                    return;
                }

                setTranscribingTarget(target);
                const sttController = new AbortController();
                const sttTimer = setTimeout(() => sttController.abort(), 30000);
                try {
                    const formData = new FormData();
                    formData.append("file", blob, `pitch_${target}.${ext}`);
                    formData.append("language", "en");
                    const res = await apiFetch("/griller/audio/transcribe", {
                        method: "POST",
                        signal: sttController.signal,
                        body: formData,
                    });
                    const transcript = (res?.text || "").trim();
                    if (!transcript) {
                        toast("info", "No Speech Detected", "Try speaking closer to the microphone.");
                        return;
                    }
                    const mergedWhisper = baseTextBeforeRecordRef.current
                        ? `${baseTextBeforeRecordRef.current} ${transcript}`.trim()
                        : transcript;
                    if (target === "pitch") {
                        setElevatorPitch(mergedWhisper);
                        toast("success", "Pitch Transcribed", `${transcript.split(/\s+/).length} words captured via Whisper.`);
                    } else if (autoSendVoice) {
                        await submitAnswerText(mergedWhisper, true);
                    } else {
                        wasVoiceInputRef.current = true;
                        setUserResponse(mergedWhisper);
                        inputRef.current?.focus();
                    }
                } catch (err: any) {
                    const msg = err?.name === "AbortError"
                        ? "Voice transcription timed out. Please try typing or speaking again."
                        : (err?.message || "Could not transcribe audio.");
                    toast("error", "Transcription Failed", msg);
                } finally {
                    clearTimeout(sttTimer);
                    setTranscribingTarget(null);
                }
            };

            mediaRecorderRef.current = recorder;
            recorder.start(250);
            setRecordingTarget(target);
        } catch (err: any) {
            toast("error", "Microphone Access Denied", err?.message || "Allow microphone permissions to speak.");
        }
    };

    const handleRestart = () => {
        stopJudgePlayback();
        try { speechRecRef.current?.stop?.(); } catch { /* ignore */ }
        speechRecRef.current = null;
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
            mediaRecorderRef.current.stop();
        }
        isSubmittingRef.current = false;
        setIsTyping(false);
        setStage("setup");
        setSessionId("");
        sessionIdRef.current = "";
        setJudgeScores({ vikram: 50, garry: 50, aarav: 50 });
        setJudgeStatus({ vikram: "active", garry: "active", aarav: "active" });
        setJudgeDialogs({ vikram: [], garry: [], aarav: [] });
        setFeedMessages([]);
        setShowDockMenu(false);
        setActiveSpeaker("vikram");
        activeSpeakerRef.current = "vikram";
        setVerdict("");
        setJudgesVerdictData([]);
        setCombinedTermSheet(null);
        setEvaluations([]);
        setReport(null);
        setRoundNumber(1);
        setUserResponse("");
    };

    const scoreColor = (s: number, st: string) =>
        st === "dropped_out" ? T.red : s >= 70 ? T.green : s >= 40 ? T.amber : T.red;

    function isSpeakingAny(): boolean {
        return judgeStatus[activeSpeaker] === "active";
    }

    const activeJudge = JUDGES[activeSpeaker];
    const activeColors = JUDGE_COLORS[activeSpeaker];

    // ══════════════════════════════════════════════════════════════════════════
    return (
        <DashboardLayout>
            <ToastProvider />
            <div style={{ maxWidth: 1340, margin: "0 auto", padding: "24px 24px 80px", color: T.text }}>

                {/* ── Page Header ── */}
                <div style={{
                    display: "flex", justifyContent: "space-between", alignItems: "center",
                    paddingBottom: 24, marginBottom: 32,
                    borderBottom: `1px solid ${T.borderMid}`
                }}>
                    <button
                        onClick={() => router.push("/advanced")}
                        style={{
                            display: "flex", alignItems: "center", gap: 8,
                            background: "none", border: `1px solid ${T.borderStrong}`, borderRadius: 12,
                            color: T.textSecond, padding: "8px 14px", cursor: "pointer",
                            fontSize: 11, letterSpacing: "0.08em", fontWeight: 600,
                            transition: "color 0.15s, border-color 0.15s",
                        }}
                        onMouseEnter={e => {
                            (e.currentTarget as HTMLButtonElement).style.color = T.text;
                            (e.currentTarget as HTMLButtonElement).style.borderColor = T.gold;
                        }}
                        onMouseLeave={e => {
                            (e.currentTarget as HTMLButtonElement).style.color = T.textSecond;
                            (e.currentTarget as HTMLButtonElement).style.borderColor = T.borderStrong;
                        }}
                    >
                        <ArrowLeft size={12} /> ADVANCED
                    </button>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <div style={{ width: 6, height: 6, background: T.gold, borderRadius: "50%" }} />
                        <span style={{ fontSize: 10, letterSpacing: "0.22em", fontWeight: 700, color: T.textDim, textTransform: "uppercase" }}>
                            Investment Panel Simulator
                        </span>
                    </div>
                </div>

                {/* ═══════════════════════════════════════════════════════════
                    STAGE 1 — SETUP
                ════════════════════════════════════════════════════════════ */}
                {stage === "setup" && (
                    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>

                        {/* Hero */}
                        <div style={{
                            background: T.card,
                            border: `1px solid ${T.borderMid}`, borderRadius: 14,
                            borderTop: `3px solid ${T.gold}`,
                            padding: "48px 40px",
                            textAlign: "center",
                            marginBottom: 32,
                        }}>
                            <div style={{
                                display: "inline-flex", alignItems: "center", gap: 8,
                                background: T.goldMuted, border: `1px solid ${T.goldBorder}`, borderRadius: 8,
                                padding: "5px 14px", marginBottom: 20,
                            }}>
                                <Briefcase size={10} style={{ color: T.gold }} />
                                <span style={{ fontSize: 9, letterSpacing: "0.2em", fontWeight: 700, color: T.gold, textTransform: "uppercase" }}>
                                    Multi-Agent Due Diligence
                                </span>
                            </div>
                            <h1 style={{
                                fontSize: 34, fontWeight: 800, letterSpacing: "-0.02em",
                                color: T.text, margin: "0 0 12px", lineHeight: 1.1,
                                fontFamily: "Outfit, sans-serif",
                            }}>
                                The Investment Panel
                            </h1>
                            <p style={{
                                fontSize: 13, color: T.textSecond, maxWidth: 520, margin: "0 auto",
                                lineHeight: 1.7, fontWeight: 400,
                            }}>
                                Three independent investors. Five rounds of scrutiny. Each panelist interrogates your venture from their domain — metrics, product, and vision. Secure commitment from at least two to close the round.
                            </p>

                            {/* Rule strip */}
                            <div style={{
                                display: "grid", gridTemplateColumns: "repeat(3, 1fr)",
                                gap: 0, marginTop: 36, borderTop: `1px solid ${T.border}`,
                                paddingTop: 24,
                            }}>
                                {[
                                    { icon: <Users size={14} />, label: "3 Panelists", sub: "Independent perspectives" },
                                    { icon: <Target size={14} />, label: "5 Rounds", sub: "Sequential questioning" },
                                    { icon: <TrendingUp size={14} />, label: "2/3 Majority", sub: "Required to close" },
                                ].map((item, i) => (
                                    <div key={i} style={{
                                        padding: "0 24px",
                                        borderRight: i < 2 ? `1px solid ${T.border}` : "none",
                                        display: "flex", flexDirection: "column", alignItems: "center", gap: 6,
                                    }}>
                                        <span style={{ color: T.gold }}>{item.icon}</span>
                                        <span style={{ fontSize: 12, fontWeight: 700, color: T.text }}>{item.label}</span>
                                        <span style={{ fontSize: 10, color: T.textDim, letterSpacing: "0.05em" }}>{item.sub}</span>
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* Panel Bios */}
                        <div style={{ marginBottom: 32 }}>
                            <div style={{
                                display: "flex", alignItems: "center", justifyContent: "space-between",
                                marginBottom: 16, paddingBottom: 12, borderBottom: `1px solid ${T.border}`
                            }}>
                                <span style={{ fontSize: 10, letterSpacing: "0.18em", fontWeight: 700, color: T.textDim, textTransform: "uppercase" }}>
                                    Panel Composition
                                </span>
                            </div>
                            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16 }}>
                                {Object.values(JUDGES).map(j => {
                                    const c = JUDGE_COLORS[j.id];
                                    return (
                                        <div key={j.id} style={{
                                            background: T.card, border: `1px solid ${T.borderMid}`, borderRadius: 14,
                                            borderLeft: `3px solid ${c.accent}`,
                                            padding: "20px 20px 20px 18px",
                                        }}>
                                            <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14 }}>
                                                <div style={{
                                                    width: 44, height: 44, overflow: "hidden",
                                                    border: `1px solid ${c.border}`, borderRadius: 12, flexShrink: 0,
                                                }}>
                                                    <img src={j.avatar} alt={j.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                                                </div>
                                                <div>
                                                    <div style={{ fontSize: 13, fontWeight: 700, color: T.text, marginBottom: 1, fontFamily: "Outfit, sans-serif" }}>
                                                        {j.name}
                                                    </div>
                                                    <div style={{ fontSize: 9, letterSpacing: "0.12em", fontWeight: 700, color: c.accent, textTransform: "uppercase" }}>
                                                        {j.title}
                                                    </div>
                                                    <div style={{ fontSize: 9, color: T.textDim, marginTop: 1 }}>{j.firm}</div>
                                                </div>
                                            </div>

                                            <div style={{
                                                display: "inline-flex", alignItems: "center", gap: 5,
                                                background: c.muted, border: `1px solid ${c.border}`, borderRadius: 8,
                                                padding: "3px 9px", marginBottom: 10,
                                            }}>
                                                <span style={{ fontSize: 8, letterSpacing: "0.14em", fontWeight: 700, color: c.accent, textTransform: "uppercase" }}>
                                                    {j.specialty}
                                                </span>
                                            </div>

                                            <p style={{ fontSize: 11, color: T.textSecond, lineHeight: 1.6, margin: "0 0 12px" }}>
                                                {j.shortDesc}
                                            </p>

                                            <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                                                {j.focus.map(f => (
                                                    <span key={f} style={{
                                                        fontSize: 8, padding: "3px 7px",
                                                        border: `1px solid ${T.border}`, borderRadius: 8,
                                                        color: T.textDim, letterSpacing: "0.06em", fontWeight: 600,
                                                    }}>{f}</span>
                                                ))}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>

                        {/* Submission Form */}
                        <form onSubmit={handleStartGrilling}>
                            <div style={{
                                background: T.card, border: `1px solid ${T.borderMid}`, borderRadius: 14,
                                padding: "28px 28px 24px", marginBottom: 20,
                            }}>
                                <div style={{
                                    display: "flex", alignItems: "center", justifyContent: "space-between",
                                    marginBottom: 20, paddingBottom: 14, borderBottom: `1px solid ${T.border}`
                                }}>
                                    <span style={{ fontSize: 10, letterSpacing: "0.16em", fontWeight: 700, color: T.text, textTransform: "uppercase" }}>
                                        Venture Submission
                                    </span>
                                    <button
                                        type="button"
                                        onClick={handlePrefillDemo}
                                        style={{
                                            background: T.goldMuted, border: `1px solid ${T.goldBorder}`, borderRadius: 8,
                                            color: T.gold, padding: "5px 12px", cursor: "pointer",
                                            fontSize: 9, letterSpacing: "0.12em", fontWeight: 700, textTransform: "uppercase",
                                        }}
                                    >
                                        Load Example
                                    </button>
                                </div>

                                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 16 }}>
                                    <div>
                                        <label style={{
                                            display: "block", fontSize: 9, letterSpacing: "0.14em",
                                            fontWeight: 700, color: T.textDim, textTransform: "uppercase",
                                            marginBottom: 8
                                        }}>Company Name</label>
                                        <input
                                            type="text"
                                            value={startupName}
                                            onChange={e => setStartupName(e.target.value)}
                                            placeholder="e.g. EcoScale AI"
                                            style={{
                                                width: "100%", background: T.surface,
                                                border: `1px solid ${T.borderMid}`, borderRadius: 12, color: T.text,
                                                padding: "10px 14px", fontSize: 12, fontWeight: 500,
                                                outline: "none", boxSizing: "border-box",
                                            }}
                                        />
                                    </div>
                                    <div>
                                        <label style={{
                                            display: "block", fontSize: 9, letterSpacing: "0.14em",
                                            fontWeight: 700, color: T.textDim, textTransform: "uppercase",
                                            marginBottom: 8
                                        }}>Sector</label>
                                        <input
                                            type="text"
                                            value={industry}
                                            onChange={e => setIndustry(e.target.value)}
                                            placeholder="e.g. CleanTech SaaS"
                                            style={{
                                                width: "100%", background: T.surface,
                                                border: `1px solid ${T.borderMid}`, borderRadius: 12, color: T.text,
                                                padding: "10px 14px", fontSize: 12, fontWeight: 500,
                                                outline: "none", boxSizing: "border-box",
                                            }}
                                        />
                                    </div>
                                </div>

                                <div>
                                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                                        <label style={{
                                            display: "block", fontSize: 9, letterSpacing: "0.14em",
                                            fontWeight: 700, color: T.textDim, textTransform: "uppercase",
                                        }}>Executive Summary</label>
                                        <button
                                            type="button"
                                            disabled={transcribingTarget === "pitch"}
                                            onClick={() => startOrStopRecording("pitch")}
                                            style={{
                                                display: "inline-flex", alignItems: "center", gap: 6,
                                                background: recordingTarget === "pitch" ? T.redMuted : T.goldMuted,
                                                border: `1px solid ${recordingTarget === "pitch" ? T.redBorder : T.goldBorder}`, borderRadius: 8,
                                                color: recordingTarget === "pitch" ? T.red : T.gold,
                                                padding: "4px 10px", cursor: "pointer",
                                                fontSize: 9, letterSpacing: "0.1em", fontWeight: 700, textTransform: "uppercase",
                                            }}
                                        >
                                            {transcribingTarget === "pitch" ? (
                                                <><RefreshCw size={10} style={{ animation: "spin 1s linear infinite" }} /> Transcribing...</>
                                            ) : recordingTarget === "pitch" ? (
                                                <><Square size={10} /> Stop ({recordingSeconds}s)</>
                                            ) : (
                                                <><Mic size={10} /> Speak Pitch</>
                                            )}
                                        </button>
                                    </div>
                                    <textarea
                                        value={elevatorPitch}
                                        onChange={e => setElevatorPitch(e.target.value)}
                                        placeholder="Describe your venture in one or two concise sentences — or click 'Speak Pitch'..."
                                        rows={3}
                                        style={{
                                            width: "100%", background: T.surface,
                                            border: `1px solid ${T.borderMid}`, borderRadius: 12, color: T.text,
                                            padding: "10px 14px", fontSize: 12, fontWeight: 500,
                                            outline: "none", resize: "none", boxSizing: "border-box",
                                            lineHeight: 1.6,
                                        }}
                                    />
                                </div>
                            </div>

                            <div style={{ display: "flex", justifyContent: "flex-end" }}>
                                <button
                                    type="submit"
                                    disabled={isTyping}
                                    style={{
                                        display: "flex", alignItems: "center", gap: 10,
                                        background: T.gold, color: "var(--accent-contrast, #FFFFFF)",
                                        padding: "13px 28px", border: "none", cursor: "pointer",
                                        fontSize: 11, letterSpacing: "0.14em", fontWeight: 800,
                                        textTransform: "uppercase", opacity: isTyping ? 0.5 : 1,
                                        transition: "opacity 0.15s",
                                    }}
                                >
                                    {isTyping
                                        ? <><RefreshCw size={13} style={{ animation: "spin 1s linear infinite" }} /> Initialising Session</>
                                        : <><Briefcase size={13} /> Enter the Boardroom <ChevronRight size={13} /></>
                                    }
                                </button>
                            </div>
                        </form>
                    </motion.div>
                )}

                {/* ═══════════════════════════════════════════════════════════
                    STAGE 2 — GRILLING (Virtual Boardroom Stage + Chat Sidebar)
                ════════════════════════════════════════════════════════════ */}
                {stage === "grilling" && (
                    <div className="griller-stage-grid">
                        {/* ── LEFT: Virtual Boardroom Call Stage ── */}
                        <div style={{
                            position: "relative",
                            background: T.card,
                            border: `1px solid ${T.borderMid}`,
                            borderRadius: 24,
                            padding: "22px 24px 26px",
                            overflow: "hidden",
                            display: "flex",
                            flexDirection: "column",
                            justifyContent: "space-between",
                            minHeight: 640,
                            boxShadow: "0 20px 50px rgba(0, 0, 0, 0.28)",
                        }}>
                            {/* Ambient FounderHQ Steel Cobalt radial glow & wave lines */}
                            <div style={{
                                position: "absolute", inset: 0, pointerEvents: "none",
                                background: "radial-gradient(circle at 18% 15%, var(--accent-soft, rgba(59,130,246,0.14)) 0%, transparent 48%), radial-gradient(circle at 52% 88%, var(--accent-soft, rgba(59,130,246,0.18)) 0%, transparent 55%)",
                            }} />
                            <svg
                                viewBox="0 0 900 220"
                                preserveAspectRatio="none"
                                style={{
                                    position: "absolute", left: 0, right: 0, bottom: 0, width: "100%", height: 180,
                                    pointerEvents: "none", opacity: 0.45,
                                }}
                            >
                                <path
                                    d="M0,160 C180,90 320,210 490,130 C660,55 770,175 900,115 L900,220 L0,220 Z"
                                    fill="url(#grillerWaveGrad1)"
                                />
                                <path
                                    d="M0,185 C220,125 360,215 560,150 C710,105 810,190 900,155"
                                    fill="none"
                                    stroke="var(--accent-primary, #3b82f6)"
                                    strokeOpacity="0.4"
                                    strokeWidth="1.5"
                                />
                                <defs>
                                    <linearGradient id="grillerWaveGrad1" x1="0%" y1="0%" x2="100%" y2="0%">
                                        <stop offset="0%" stopColor="var(--accent-primary, #3b82f6)" stopOpacity="0.06" />
                                        <stop offset="50%" stopColor="var(--accent-cyan, #60a5fa)" stopOpacity="0.22" />
                                        <stop offset="100%" stopColor="var(--accent-primary, #3b82f6)" stopOpacity="0.05" />
                                    </linearGradient>
                                </defs>
                            </svg>

                            {/* Top Stage Bar */}
                            <div style={{
                                position: "relative", zIndex: 2,
                                display: "flex", alignItems: "center", justifyContent: "space-between",
                                flexWrap: "wrap", gap: 12, marginBottom: 18,
                            }}>
                                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                                    <span style={{
                                        fontFamily: "Outfit, sans-serif", fontSize: 13, fontWeight: 700,
                                        color: T.text, padding: "5px 12px", borderRadius: 9999,
                                        background: T.surface, border: `1px solid ${T.borderMid}`,
                                    }}>
                                        {startupName || "Venture Pitch"}
                                    </span>
                                    <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                                        {[1, 2, 3, 4, 5].map(r => (
                                            <div key={r} style={{
                                                width: 22, height: 4, borderRadius: 9999,
                                                background: r <= roundNumber ? T.gold : T.borderMid,
                                                transition: "background 0.3s",
                                            }} />
                                        ))}
                                        <span style={{ fontSize: 10, color: T.textSecond, fontWeight: 700, marginLeft: 4, fontFamily: "monospace" }}>
                                            Round {roundNumber}/5
                                        </span>
                                    </div>
                                </div>

                                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                    <span style={{
                                        display: "inline-flex", alignItems: "center", gap: 6,
                                        padding: "5px 12px", borderRadius: 9999,
                                        background: speakingJudge ? T.goldMuted : T.surface,
                                        border: `1px solid ${speakingJudge ? T.goldBorder : T.borderMid}`,
                                        fontSize: 10, fontWeight: 700,
                                        color: speakingJudge ? T.gold : T.textSecond,
                                    }}>
                                        <span style={{
                                            width: 7, height: 7, borderRadius: "50%",
                                            background: speakingJudge ? T.gold : recordingTarget === "answer" ? T.green : T.textDim,
                                        }} />
                                        {speakingJudge
                                            ? `${JUDGES[speakingJudge]?.name} speaking`
                                            : isTyping
                                            ? "Panel deliberating..."
                                            : `${activeJudge?.name}'s turn`}
                                    </span>
                                </div>
                            </div>

                            {/* ── 3 Circular Judge Avatars Row ── */}
                            <div className="griller-judges-row" style={{ position: "relative", zIndex: 2, margin: "6px 0 18px" }}>
                                {(["vikram", "garry", "aarav"] as const).map((jId) => {
                                    const j = JUDGES[jId];
                                    const c = JUDGE_COLORS[jId];
                                    const score = judgeScores[jId] ?? 50;
                                    const status = judgeStatus[jId] || "active";
                                    const isOut = status === "dropped_out";
                                    const isSpeakingVoice = speakingJudge === jId && !isOut;
                                    const isActiveTurn = activeSpeaker === jId && !isOut;
                                    const ringColor = isOut
                                        ? T.red
                                        : isSpeakingVoice || isActiveTurn
                                        ? "var(--accent-primary, #3b82f6)"
                                        : T.borderStrong;

                                    return (
                                        <motion.div
                                            key={jId}
                                            layout
                                            style={{
                                                display: "flex",
                                                flexDirection: "column",
                                                alignItems: "center",
                                                opacity: isOut ? 0.45 : 1,
                                                transition: "opacity 0.35s",
                                            }}
                                        >
                                            {/* Circular Avatar + Overlapping Wave Badge */}
                                            <div style={{ position: "relative", marginBottom: -14, zIndex: 2 }}>
                                                <div style={{
                                                    width: 96, height: 96, borderRadius: "50%",
                                                    padding: 3,
                                                    background: isSpeakingVoice || isActiveTurn
                                                        ? "linear-gradient(135deg, var(--accent-primary, #3b82f6), var(--accent-cyan, #60a5fa))"
                                                        : ringColor,
                                                    boxShadow: isSpeakingVoice
                                                        ? "0 0 28px var(--accent-soft, rgba(59,130,246,0.45))"
                                                        : isActiveTurn
                                                        ? "0 0 18px var(--accent-soft, rgba(59,130,246,0.28))"
                                                        : "none",
                                                    transition: "box-shadow 0.3s, background 0.3s",
                                                }}>
                                                    <div style={{
                                                        width: "100%", height: "100%", borderRadius: "50%",
                                                        overflow: "hidden", background: T.surface,
                                                        border: `2px solid ${T.card}`,
                                                    }}>
                                                        <img src={j.avatar} alt={j.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                                                    </div>
                                                </div>

                                                {/* Overlapping Audio Wave Badge */}
                                                <div style={{
                                                    position: "absolute", left: "50%", bottom: -4, transform: "translateX(-50%)",
                                                    width: 30, height: 30, borderRadius: "50%",
                                                    background: isOut
                                                        ? T.red
                                                        : isSpeakingVoice || isActiveTurn
                                                        ? T.cta
                                                        : T.elevated,
                                                    border: `2px solid ${T.card}`,
                                                    display: "flex", alignItems: "center", justifyContent: "center",
                                                    color: isOut ? "#FFFFFF" : (isSpeakingVoice || isActiveTurn) ? T.contrast : T.textSecond,
                                                    boxShadow: isSpeakingVoice ? "0 0 14px var(--accent-soft, rgba(213,236,92,0.45))" : "none",
                                                }}>
                                                    {isOut ? <MicOff size={13} /> : <AudioLines size={14} />}
                                                </div>
                                            </div>

                                            {/* Glass Nameplate Card */}
                                            <div style={{
                                                width: "100%",
                                                background: "color-mix(in srgb, var(--surface-2, #16181f) 84%, transparent)",
                                                backdropFilter: "blur(12px)",
                                                border: `1px solid ${isActiveTurn ? T.goldBorder : T.borderMid}`,
                                                borderRadius: 16,
                                                padding: "22px 14px 12px",
                                                textAlign: "center",
                                                boxShadow: isActiveTurn ? "0 8px 24px rgba(0,0,0,0.22)" : "none",
                                                transition: "border-color 0.3s",
                                            }}>
                                                <div style={{
                                                    fontFamily: "Outfit, sans-serif", fontSize: 13.5, fontWeight: 700,
                                                    color: T.text, marginBottom: 2,
                                                }}>
                                                    {j.name}
                                                </div>
                                                <div style={{
                                                    fontSize: 11, color: T.textSecond, fontWeight: 500, marginBottom: 10,
                                                }}>
                                                    {j.specialty}
                                                </div>

                                                {/* Conviction Mini-Meter */}
                                                <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "0 4px" }}>
                                                    <div style={{ flex: 1, height: 4, borderRadius: 9999, background: T.borderMid, overflow: "hidden" }}>
                                                        <div style={{
                                                            height: "100%", width: `${score}%`, borderRadius: 9999,
                                                            background: isOut ? T.red : c.accent,
                                                            transition: "width 0.6s ease",
                                                        }} />
                                                    </div>
                                                    <span style={{
                                                        fontSize: 10, fontFamily: "monospace", fontWeight: 700,
                                                        color: scoreColor(score, status),
                                                    }}>
                                                        {isOut ? "PASS" : `${score}%`}
                                                    </span>
                                                </div>
                                            </div>
                                        </motion.div>
                                    );
                                })}
                            </div>

                            {/* ── Center-Bottom: Founder Spotlight with Symmetrical Waveforms ── */}
                            <div style={{
                                position: "relative", zIndex: 2,
                                display: "flex", flexDirection: "column", alignItems: "center",
                                margin: "6px 0 18px",
                            }}>
                                <div style={{
                                    display: "flex", alignItems: "center", justifyContent: "center",
                                    gap: 18, width: "100%", maxWidth: 640,
                                }}>
                                    {/* Left Symmetrical Waveform */}
                                    <div style={{
                                        display: "flex", alignItems: "center", justifyContent: "flex-end",
                                        gap: 4, flex: 1, height: 64, overflow: "hidden",
                                    }}>
                                        {[14, 22, 34, 24, 46, 30, 54, 38, 60, 42, 48, 28, 36, 20].map((h, idx) => {
                                            const isFounderActive = recordingTarget === "answer";
                                            const isThinking = isTyping || transcribingTarget === "answer";
                                            const barHeight = isFounderActive ? h : isThinking ? Math.round(h * 0.55) : Math.max(6, Math.round(h * 0.25));
                                            return (
                                                <span
                                                    key={`lw-${idx}`}
                                                    className={isFounderActive ? "griller-wave-bar active" : isThinking ? "griller-wave-bar thinking" : "griller-wave-bar"}
                                                    style={{
                                                        width: 3.5,
                                                        height: barHeight,
                                                        borderRadius: 9999,
                                                        background: "linear-gradient(180deg, var(--accent-cyan, #60a5fa), var(--accent-primary, #3b82f6))",
                                                        opacity: isFounderActive ? 0.45 + (idx / 14) * 0.55 : 0.35 + (idx / 14) * 0.35,
                                                        animationDelay: `${idx * 0.06}s`,
                                                    }}
                                                />
                                            );
                                        })}
                                    </div>

                                    {/* Founder Circular Avatar */}
                                    <div style={{ position: "relative", flexShrink: 0 }}>
                                        <div style={{
                                            width: 112, height: 112, borderRadius: "50%",
                                            padding: 3.5,
                                            background: recordingTarget === "answer"
                                                ? "linear-gradient(135deg, var(--accent-emerald, #10b981), var(--accent-primary, #3b82f6))"
                                                : "linear-gradient(135deg, var(--accent-primary, #3b82f6), var(--accent-cyan, #60a5fa))",
                                            boxShadow: recordingTarget === "answer"
                                                ? "0 0 36px rgba(16,185,129,0.45)"
                                                : "0 0 30px var(--accent-soft, rgba(59,130,246,0.34))",
                                            transition: "box-shadow 0.3s",
                                        }}>
                                            <div style={{
                                                width: "100%", height: "100%", borderRadius: "50%",
                                                overflow: "hidden", background: T.elevated,
                                                border: `2.5px solid ${T.card}`,
                                                display: "flex", alignItems: "center", justifyContent: "center",
                                            }}>
                                                {user?.avatar_url ? (
                                                    <img src={user.avatar_url} alt={user.name || "Founder"} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                                                ) : (
                                                    <div style={{
                                                        width: "100%", height: "100%",
                                                        background: "linear-gradient(145deg, var(--surface-2, #16181f), var(--accent-soft, rgba(59,130,246,0.22)))",
                                                        display: "flex", alignItems: "center", justifyContent: "center",
                                                        fontFamily: "Outfit, sans-serif", fontSize: 34, fontWeight: 800, color: T.text,
                                                    }}>
                                                        {(user?.name || "F").slice(0, 1).toUpperCase()}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    </div>

                                    {/* Right Symmetrical Waveform */}
                                    <div style={{
                                        display: "flex", alignItems: "center", justifyContent: "flex-start",
                                        gap: 4, flex: 1, height: 64, overflow: "hidden",
                                    }}>
                                        {[20, 36, 28, 48, 42, 60, 38, 54, 30, 46, 24, 34, 22, 14].map((h, idx) => {
                                            const isFounderActive = recordingTarget === "answer";
                                            const isThinking = isTyping || transcribingTarget === "answer";
                                            const barHeight = isFounderActive ? h : isThinking ? Math.round(h * 0.55) : Math.max(6, Math.round(h * 0.25));
                                            return (
                                                <span
                                                    key={`rw-${idx}`}
                                                    className={isFounderActive ? "griller-wave-bar active" : isThinking ? "griller-wave-bar thinking" : "griller-wave-bar"}
                                                    style={{
                                                        width: 3.5,
                                                        height: barHeight,
                                                        borderRadius: 9999,
                                                        background: "linear-gradient(180deg, var(--accent-cyan, #60a5fa), var(--accent-primary, #3b82f6))",
                                                        opacity: isFounderActive ? 1 - (idx / 14) * 0.55 : 0.7 - (idx / 14) * 0.35,
                                                        animationDelay: `${idx * 0.06}s`,
                                                    }}
                                                />
                                            );
                                        })}
                                    </div>
                                </div>

                                {/* Founder Status Pill */}
                                <div style={{
                                    marginTop: -12, zIndex: 3,
                                    display: "inline-flex", alignItems: "center", gap: 8,
                                    padding: "6px 16px", borderRadius: 9999,
                                    background: T.surface,
                                    border: `1px solid ${recordingTarget === "answer" ? T.greenBorder : T.borderStrong}`,
                                    boxShadow: "0 6px 18px rgba(0,0,0,0.22)",
                                }}>
                                    <span style={{
                                        width: 8, height: 8, borderRadius: "50%",
                                        background: recordingTarget === "answer"
                                            ? T.green
                                            : transcribingTarget === "answer" || isTyping
                                            ? T.amber
                                            : speakingJudge
                                            ? T.gold
                                            : T.green,
                                    }} />
                                    <span style={{ fontSize: 11.5, fontWeight: 600, color: T.text }}>
                                        {recordingTarget === "answer"
                                            ? `Founder (Speaking... ${recordingSeconds}s)`
                                            : transcribingTarget === "answer"
                                            ? "Founder (Transcribing...)"
                                            : isTyping
                                            ? "Panel Reviewing Answer..."
                                            : speakingJudge
                                            ? `${user?.name?.split(" ")[0] || "Founder"} (Listening...)`
                                            : `${user?.name?.split(" ")[0] || "Founder"} (Your Turn)`}
                                    </span>
                                </div>
                            </div>

                            {/* ── Bottom Floating Control Dock ── */}
                            <div style={{ position: "relative", zIndex: 4, display: "flex", justifyContent: "center" }}>
                                {showDockMenu && (
                                    <div style={{
                                        position: "absolute", bottom: 68,
                                        background: T.surface, border: `1px solid ${T.borderStrong}`,
                                        borderRadius: 16, padding: 10, width: 250,
                                        boxShadow: "0 16px 36px rgba(0,0,0,0.35)",
                                        display: "flex", flexDirection: "column", gap: 6,
                                    }}>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                const lastQ = [...(judgeDialogs[activeSpeaker] || [])].reverse().find((d) => d.speaker === "judge");
                                                if (lastQ?.text) {
                                                    stopJudgePlayback();
                                                    enqueueJudgeSpeech([{ judgeId: activeSpeaker, text: lastQ.text }]);
                                                }
                                                setShowDockMenu(false);
                                            }}
                                            style={{
                                                display: "flex", alignItems: "center", gap: 8, width: "100%",
                                                background: T.cardHover, border: `1px solid ${T.border}`, borderRadius: 10,
                                                color: T.text, padding: "8px 12px", cursor: "pointer",
                                                fontSize: 11, fontWeight: 600, textAlign: "left",
                                            }}
                                        >
                                            <Volume2 size={13} style={{ color: T.gold }} /> Replay Current Question
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setAutoSendVoice((v) => !v)}
                                            style={{
                                                display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%",
                                                background: T.cardHover, border: `1px solid ${T.border}`, borderRadius: 10,
                                                color: T.text, padding: "8px 12px", cursor: "pointer",
                                                fontSize: 11, fontWeight: 600,
                                            }}
                                        >
                                            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                                <Mic size={13} style={{ color: autoSendVoice ? T.green : T.textDim }} /> Auto-Send Voice
                                            </span>
                                            <span style={{ fontSize: 10, fontFamily: "monospace", color: autoSendVoice ? T.green : T.textDim }}>
                                                {autoSendVoice ? "ON" : "OFF"}
                                            </span>
                                        </button>
                                    </div>
                                )}

                                <div style={{
                                    display: "inline-flex", alignItems: "center", gap: 14,
                                    padding: "10px 22px", borderRadius: 9999,
                                    background: "color-mix(in srgb, var(--surface-1, #12141a) 90%, transparent)",
                                    backdropFilter: "blur(14px)",
                                    border: `1px solid ${T.borderStrong}`,
                                    boxShadow: "0 12px 32px rgba(0, 0, 0, 0.28)",
                                }}>
                                    {/* Mic Button */}
                                    <button
                                        type="button"
                                        disabled={isTyping || transcribingTarget === "answer"}
                                        onClick={() => startOrStopRecording("answer")}
                                        title={recordingTarget === "answer" ? "Stop recording & send" : "Speak your answer"}
                                        style={{
                                            width: 44, height: 44, borderRadius: "50%",
                                            background: recordingTarget === "answer" ? T.red : T.elevated,
                                            border: `1px solid ${recordingTarget === "answer" ? T.red : T.borderStrong}`,
                                            color: recordingTarget === "answer" ? "#FFFFFF" : T.text,
                                            display: "flex", alignItems: "center", justifyContent: "center",
                                            cursor: isTyping || transcribingTarget === "answer" ? "not-allowed" : "pointer",
                                            opacity: isTyping || transcribingTarget === "answer" ? 0.5 : 1,
                                            boxShadow: recordingTarget === "answer" ? "0 0 18px rgba(239,68,68,0.45)" : "none",
                                        }}
                                    >
                                        {transcribingTarget === "answer" ? (
                                            <RefreshCw size={17} style={{ animation: "spin 1s linear infinite" }} />
                                        ) : recordingTarget === "answer" ? (
                                            <Square size={16} />
                                        ) : (
                                            <Mic size={18} />
                                        )}
                                    </button>

                                    {/* End / Withdraw Call Pill */}
                                    <button
                                        type="button"
                                        onClick={handleRestart}
                                        title="End session & withdraw"
                                        style={{
                                            width: 58, height: 44, borderRadius: 9999,
                                            background: T.red, border: "none", color: "#FFFFFF",
                                            display: "flex", alignItems: "center", justifyContent: "center",
                                            cursor: "pointer",
                                            boxShadow: "0 4px 16px rgba(239, 68, 68, 0.38)",
                                        }}
                                    >
                                        <PhoneOff size={18} />
                                    </button>

                                    {/* Speaker Toggle */}
                                    <button
                                        type="button"
                                        onClick={() => setVoiceEnabled((v) => !v)}
                                        title={voiceEnabled ? "Mute panel voices" : "Unmute panel voices"}
                                        style={{
                                            width: 44, height: 44, borderRadius: "50%",
                                            background: voiceEnabled ? T.elevated : T.redMuted,
                                            border: `1px solid ${voiceEnabled ? T.borderStrong : T.redBorder}`,
                                            color: voiceEnabled ? T.text : T.red,
                                            display: "flex", alignItems: "center", justifyContent: "center",
                                            cursor: "pointer",
                                        }}
                                    >
                                        {voiceEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}
                                    </button>

                                    {/* More Options */}
                                    <button
                                        type="button"
                                        onClick={() => setShowDockMenu((s) => !s)}
                                        title="Session audio & voice options"
                                        style={{
                                            width: 44, height: 44, borderRadius: "50%",
                                            background: showDockMenu ? T.goldMuted : T.elevated,
                                            border: `1px solid ${showDockMenu ? T.goldBorder : T.borderStrong}`,
                                            color: showDockMenu ? T.gold : T.text,
                                            display: "flex", alignItems: "center", justifyContent: "center",
                                            cursor: "pointer",
                                        }}
                                    >
                                        <MoreHorizontal size={18} />
                                    </button>
                                </div>
                            </div>
                        </div>

                        {/* ── RIGHT: Live Chat & Transcript Sidebar ── */}
                        <div style={{
                            background: T.card,
                            border: `1px solid ${T.borderMid}`,
                            borderRadius: 24,
                            display: "flex",
                            flexDirection: "column",
                            height: 640,
                            overflow: "hidden",
                            boxShadow: "0 20px 50px rgba(0, 0, 0, 0.25)",
                        }}>
                            {/* Segmented Tabs: Chat | Transcript */}
                            <div style={{
                                display: "grid", gridTemplateColumns: "1fr 1fr",
                                padding: "12px 14px 0",
                                borderBottom: `1px solid ${T.border}`,
                                gap: 6,
                            }}>
                                {[
                                    { id: "chat" as const, label: "Chat", icon: <MessageSquare size={14} /> },
                                    { id: "transcript" as const, label: "Transcript", icon: <FileText size={14} /> },
                                ].map((tab) => {
                                    const active = panelTab === tab.id;
                                    return (
                                        <button
                                            key={tab.id}
                                            type="button"
                                            onClick={() => setPanelTab(tab.id)}
                                            style={{
                                                display: "flex", alignItems: "center", justifyContent: "center", gap: 7,
                                                padding: "10px 12px 12px",
                                                background: active ? T.goldMuted : "transparent",
                                                border: "none",
                                                borderBottom: active ? `2px solid ${T.gold}` : "2px solid transparent",
                                                borderTopLeftRadius: 12,
                                                borderTopRightRadius: 12,
                                                color: active ? T.text : T.textSecond,
                                                fontSize: 12.5,
                                                fontWeight: active ? 700 : 500,
                                                cursor: "pointer",
                                                transition: "all 0.15s",
                                            }}
                                        >
                                            <span style={{ color: active ? T.gold : T.textDim }}>{tab.icon}</span>
                                            {tab.label}
                                        </button>
                                    );
                                })}
                            </div>

                            {/* Feed / Transcript Body */}
                            <div
                                ref={chatScrollRef}
                                className="custom-scrollbar"
                                style={{
                                    flex: 1,
                                    overflowY: "auto",
                                    padding: "16px 14px",
                                    display: "flex",
                                    flexDirection: "column",
                                    gap: 14,
                                }}
                            >
                                {panelTab === "chat" ? (
                                    <>
                                        {feedMessages.map((msg) => {
                                            const isJudge = msg.speaker === "judge";
                                            const jMeta = msg.judgeId ? JUDGES[msg.judgeId] : null;
                                            const speakerName = isJudge ? (jMeta?.name || "Judge") : (user?.name?.split(" ")[0] || "Founder");
                                            return (
                                                <motion.div
                                                    key={msg.id}
                                                    initial={{ opacity: 0, y: 6 }}
                                                    animate={{ opacity: 1, y: 0 }}
                                                    transition={{ duration: 0.2 }}
                                                    style={{ display: "flex", flexDirection: "column", gap: 6 }}
                                                >
                                                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                                                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                                            <div style={{
                                                                width: 24, height: 24, borderRadius: "50%",
                                                                background: isJudge ? T.goldMuted : T.cta,
                                                                border: `1px solid ${isJudge ? T.goldBorder : "transparent"}`,
                                                                color: isJudge ? T.gold : T.contrast,
                                                                display: "flex", alignItems: "center", justifyContent: "center",
                                                                flexShrink: 0,
                                                            }}>
                                                                <Mic size={11} />
                                                            </div>
                                                            <span style={{ fontSize: 12, fontWeight: 700, color: T.text }}>
                                                                {speakerName}
                                                            </span>
                                                        </div>
                                                        <span style={{ fontSize: 10, color: T.textDim, fontFamily: "monospace" }}>
                                                            {msg.timestamp}
                                                        </span>
                                                    </div>

                                                    <div style={{
                                                        marginLeft: 32,
                                                        background: isJudge ? T.surface : "var(--accent-soft, rgba(213,236,92,0.14))",
                                                        border: `1px solid ${isJudge ? T.borderMid : T.goldBorder}`,
                                                        borderRadius: 16,
                                                        padding: "10px 13px",
                                                    }}>
                                                        {msg.isVoice && (
                                                            <div style={{
                                                                display: "flex", alignItems: "center", gap: 6,
                                                                marginBottom: 6, paddingBottom: 6,
                                                                borderBottom: `1px solid ${T.border}`,
                                                            }}>
                                                                <div style={{ display: "flex", alignItems: "center", gap: 2.5, flex: 1 }}>
                                                                    {[8, 14, 10, 18, 12, 20, 14, 16, 10, 15, 11, 17, 9, 13, 8].map((bh, bIdx) => (
                                                                        <span key={bIdx} style={{
                                                                            width: 2.5, height: bh, borderRadius: 9999,
                                                                            background: "var(--accent-primary, #3b82f6)", opacity: 0.85,
                                                                        }} />
                                                                    ))}
                                                                </div>
                                                                <span style={{ fontSize: 9, fontFamily: "monospace", color: T.gold, fontWeight: 700 }}>
                                                                    VOICE
                                                                </span>
                                                            </div>
                                                        )}

                                                        <p style={{
                                                            margin: 0, fontSize: 12, color: T.text,
                                                            lineHeight: 1.55, whiteSpace: "pre-wrap", wordBreak: "break-word",
                                                        }}>
                                                            {msg.text}
                                                        </p>

                                                        {isJudge && msg.judgeId && (
                                                            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 6 }}>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        stopJudgePlayback();
                                                                        enqueueJudgeSpeech([{ judgeId: msg.judgeId!, text: msg.text }]);
                                                                    }}
                                                                    style={{
                                                                        display: "inline-flex", alignItems: "center", gap: 4,
                                                                        background: "transparent", border: "none", padding: 0,
                                                                        color: T.gold, fontSize: 10, fontWeight: 600, cursor: "pointer",
                                                                    }}
                                                                >
                                                                    <Play size={10} /> Listen
                                                                </button>
                                                            </div>
                                                        )}
                                                    </div>
                                                </motion.div>
                                            );
                                        })}

                                        {isTyping && (
                                            <div style={{
                                                marginLeft: 32, padding: "10px 13px", borderRadius: 14,
                                                background: T.surface, border: `1px solid ${T.border}`,
                                                display: "flex", alignItems: "center", gap: 8,
                                            }}>
                                                <RefreshCw size={12} style={{ color: T.gold, animation: "spin 1s linear infinite" }} />
                                                <span style={{ fontSize: 11, color: T.textSecond }}>
                                                    Evaluating your answer...
                                                </span>
                                            </div>
                                        )}
                                    </>
                                ) : (
                                    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", paddingBottom: 8, borderBottom: `1px solid ${T.border}` }}>
                                            <span style={{ fontSize: 10, letterSpacing: "0.12em", fontWeight: 700, color: T.textDim, textTransform: "uppercase" }}>
                                                Session Verbatim ({feedMessages.length} turns)
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    const txt = feedMessages
                                                        .map((m) => `[${m.timestamp}] ${m.speaker === "judge" ? (JUDGES[m.judgeId || ""]?.name || "Judge") : "Founder"}: ${m.text}`)
                                                        .join("\n\n");
                                                    navigator.clipboard.writeText(txt);
                                                    toast("success", "Copied", "Full transcript copied to clipboard.");
                                                }}
                                                style={{
                                                    display: "inline-flex", alignItems: "center", gap: 5,
                                                    background: T.surface, border: `1px solid ${T.borderMid}`, borderRadius: 8,
                                                    color: T.textSecond, padding: "4px 9px", cursor: "pointer",
                                                    fontSize: 10, fontWeight: 600,
                                                }}
                                            >
                                                <Copy size={11} /> Copy
                                            </button>
                                        </div>
                                        {feedMessages.map((msg) => {
                                            const isJudge = msg.speaker === "judge";
                                            const label = isJudge ? (JUDGES[msg.judgeId || ""]?.name || "Judge") : "Founder";
                                            return (
                                                <div key={`tr-${msg.id}`} style={{
                                                    padding: "10px 12px", borderRadius: 12,
                                                    background: T.surface, border: `1px solid ${T.border}`,
                                                }}>
                                                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                                                        <span style={{ fontSize: 10, fontWeight: 700, color: isJudge ? T.gold : T.green, textTransform: "uppercase" }}>
                                                            {label}
                                                        </span>
                                                        <span style={{ fontSize: 9.5, color: T.textDim, fontFamily: "monospace" }}>
                                                            {msg.timestamp}
                                                        </span>
                                                    </div>
                                                    <p style={{ margin: 0, fontSize: 11.5, color: T.textSecond, lineHeight: 1.55 }}>
                                                        {msg.text}
                                                    </p>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>

                            {/* Bottom Message Composer Pill */}
                            <form
                                onSubmit={handleSendAnswer}
                                style={{
                                    padding: "12px 14px 14px",
                                    borderTop: `1px solid ${T.border}`,
                                    background: T.card,
                                }}
                            >
                                <div style={{
                                    display: "flex", alignItems: "center", gap: 8,
                                    background: T.surface,
                                    border: `1px solid ${recordingTarget === "answer" ? T.redBorder : T.borderStrong}`,
                                    borderRadius: 9999,
                                    padding: "5px 6px 5px 10px",
                                }}>
                                    <button
                                        type="button"
                                        disabled={isTyping || transcribingTarget === "answer"}
                                        onClick={() => startOrStopRecording("answer")}
                                        title={recordingTarget === "answer" ? "Stop recording" : "Speak answer"}
                                        style={{
                                            width: 30, height: 30, borderRadius: "50%", border: "none",
                                            background: recordingTarget === "answer" ? T.redMuted : "transparent",
                                            color: recordingTarget === "answer" ? T.red : T.textDim,
                                            display: "flex", alignItems: "center", justifyContent: "center",
                                            cursor: "pointer", flexShrink: 0,
                                        }}
                                    >
                                        {recordingTarget === "answer" ? <Square size={13} /> : <Mic size={15} />}
                                    </button>
                                    <input
                                        ref={inputRef}
                                        type="text"
                                        disabled={isTyping || transcribingTarget === "answer"}
                                        value={userResponse}
                                        onChange={(e) => setUserResponse(e.target.value)}
                                        placeholder={
                                            recordingTarget === "answer"
                                                ? `Listening (${recordingSeconds}s)...`
                                                : `Reply to ${activeJudge?.name?.split(" ")[0] || "Judge"}...`
                                        }
                                        style={{
                                            flex: 1, background: "transparent", border: "none",
                                            color: T.text, fontSize: 12.5, outline: "none", minWidth: 0,
                                        }}
                                    />
                                    <button
                                        type="submit"
                                        disabled={isTyping || transcribingTarget === "answer" || !userResponse.trim()}
                                        title="Send response"
                                        style={{
                                            width: 34, height: 34, borderRadius: "50%", border: "none",
                                            background: T.gold,
                                            color: "var(--accent-contrast, #FFFFFF)",
                                            display: "flex", alignItems: "center", justifyContent: "center",
                                            cursor: isTyping || !userResponse.trim() ? "not-allowed" : "pointer",
                                            opacity: isTyping || !userResponse.trim() ? 0.35 : 1,
                                            flexShrink: 0,
                                            transition: "opacity 0.15s",
                                        }}
                                    >
                                        {isTyping ? <RefreshCw size={14} style={{ animation: "spin 1s linear infinite" }} /> : <Send size={14} />}
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                )}

                {/* ═══════════════════════════════════════════════════════════
                    STAGE 3 — VERDICT
                ════════════════════════════════════════════════════════════ */}
                {stage === "verdict" && (
                    <motion.div
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.35 }}
                    >
                        {/* Decision banner */}
                        <div style={{
                            background: T.card,
                            border: `1px solid ${verdict === "ACCEPTED" ? T.greenBorder : T.redBorder}`, borderRadius: 14,
                            borderTop: `3px solid ${verdict === "ACCEPTED" ? T.green : T.red}`,
                            padding: "44px 40px",
                            textAlign: "center",
                            marginBottom: 28,
                        }}>
                            <div style={{ marginBottom: 16 }}>
                                {verdict === "ACCEPTED"
                                    ? <Trophy size={40} style={{ color: T.green, margin: "0 auto" }} />
                                    : <XCircle size={40} style={{ color: T.red, margin: "0 auto" }} />
                                }
                            </div>
                            <div style={{
                                fontSize: 9, letterSpacing: "0.22em", fontWeight: 700,
                                color: verdict === "ACCEPTED" ? T.green : T.red,
                                textTransform: "uppercase", marginBottom: 12,
                            }}>
                                Panel Decision
                            </div>
                            <h2 style={{
                                fontSize: 32, fontWeight: 800, letterSpacing: "-0.02em",
                                color: T.text, margin: "0 0 10px", fontFamily: "Outfit, sans-serif",
                            }}>
                                {verdict === "ACCEPTED" ? "Investment Confirmed" : "No Investment"}
                            </h2>
                            <p style={{ fontSize: 12, color: T.textSecond, maxWidth: 480, margin: "0 auto", lineHeight: 1.7 }}>
                                {verdict === "ACCEPTED"
                                    ? "A majority of the panel has committed capital. Term sheets are being prepared for review."
                                    : "The panel did not reach the required majority. Review the individual assessments below and refine your position."}
                            </p>
                        </div>

                        {/* Individual verdicts */}
                        <div style={{ marginBottom: 20 }}>
                            <div style={{
                                fontSize: 9, letterSpacing: "0.16em", fontWeight: 700, color: T.textDim,
                                textTransform: "uppercase", marginBottom: 14, paddingBottom: 10,
                                borderBottom: `1px solid ${T.border}`
                            }}>
                                Individual Assessments
                            </div>
                            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 14 }}>
                                {judgesVerdictData.map((v: any) => {
                                    const j = JUDGES[v.id];
                                    const c = JUDGE_COLORS[v.id];
                                    const accepted = v.verdict === "ACCEPTED";
                                    return (
                                        <div key={v.id} style={{
                                            background: T.card,
                                            border: `1px solid ${accepted ? T.greenBorder : T.borderMid}`, borderRadius: 12,
                                            borderTop: `3px solid ${accepted ? T.green : T.borderMid}`,
                                            padding: "18px 18px 16px",
                                        }}>
                                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12, paddingBottom: 10, borderBottom: `1px solid ${T.border}` }}>
                                                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                                    <div style={{ width: 36, height: 36, overflow: "hidden", border: `1px solid ${c.border}`, borderRadius: 12 }}>
                                                        <img src={j?.avatar} alt={v.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                                                    </div>
                                                    <div>
                                                        <div style={{ fontSize: 12, fontWeight: 700, color: T.text, fontFamily: "Outfit, sans-serif" }}>{v.name}</div>
                                                        <div style={{ fontSize: 8, color: c.accent, letterSpacing: "0.1em", fontWeight: 700, textTransform: "uppercase", marginTop: 1 }}>{j?.firm}</div>
                                                    </div>
                                                </div>
                                                <span style={{
                                                    display: "flex", alignItems: "center", gap: 4,
                                                    background: accepted ? T.greenMuted : T.redMuted,
                                                    border: `1px solid ${accepted ? T.greenBorder : T.redBorder}`, borderRadius: 8,
                                                    color: accepted ? T.green : T.red,
                                                    padding: "4px 9px", fontSize: 8,
                                                    letterSpacing: "0.12em", fontWeight: 700, textTransform: "uppercase",
                                                }}>
                                                    {accepted ? <CheckCircle2 size={9} /> : <XCircle size={9} />}
                                                    {accepted ? "Invest" : "Pass"}
                                                </span>
                                            </div>

                                            <p style={{ fontSize: 11, color: T.textSecond, lineHeight: 1.6, fontStyle: "italic", margin: "0 0 12px", paddingBottom: 12, borderBottom: `1px solid ${T.border}` }}>
                                                "{v.verdict_reason}"
                                            </p>

                                            {/* Grade grid */}
                                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, marginBottom: accepted && v.term_sheet ? 14 : 0 }}>
                                                {Object.entries(v.grades || {}).map(([key, grade]) => (
                                                    <div key={key} style={{
                                                        background: T.surface, border: `1px solid ${T.border}`, borderRadius: 12,
                                                        padding: "6px 8px", display: "flex", justifyContent: "space-between", alignItems: "center",
                                                    }}>
                                                        <span style={{ fontSize: 8, color: T.textDim, letterSpacing: "0.08em", textTransform: "uppercase", fontWeight: 600 }}>{key}</span>
                                                        <span style={{ fontSize: 11, fontFamily: "monospace", fontWeight: 700, color: c.accent }}>{grade as string}</span>
                                                    </div>
                                                ))}
                                            </div>

                                            {accepted && v.term_sheet && (
                                                <div style={{ borderTop: `1px solid ${T.border}`, paddingTop: 12, display: "flex", flexDirection: "column", gap: 5 }}>
                                                    <span style={{ fontSize: 8, color: T.textDim, letterSpacing: "0.14em", fontWeight: 700, textTransform: "uppercase", marginBottom: 2 }}>
                                                        Proposed Terms
                                                    </span>
                                                    {[
                                                        { label: "Capital", value: `₹${(v.term_sheet.amount / 10000000).toFixed(2)} Cr` },
                                                        { label: "Valuation", value: `₹${(v.term_sheet.post_money_val / 10000000).toFixed(2)} Cr` },
                                                        { label: "Dilution", value: `${v.term_sheet.equity_dilution}%` },
                                                    ].map(row => (
                                                        <div key={row.label} style={{ display: "flex", justifyContent: "space-between" }}>
                                                            <span style={{ fontSize: 10, color: T.textDim }}>{row.label}</span>
                                                            <span style={{ fontSize: 10, fontFamily: "monospace", fontWeight: 700, color: T.green }}>{row.value}</span>
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>

                        {/* Syndicate term sheet */}
                        {verdict === "ACCEPTED" && combinedTermSheet && (
                            <div style={{
                                background: T.card,
                                border: `1px solid ${T.greenBorder}`, borderRadius: 14,
                                borderTop: `3px solid ${T.green}`,
                                padding: "22px 24px",
                                marginBottom: 24,
                            }}>
                                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 18, paddingBottom: 14, borderBottom: `1px solid ${T.border}` }}>
                                    <CheckCircle2 size={14} style={{ color: T.green }} />
                                    <span style={{ fontSize: 10, letterSpacing: "0.16em", fontWeight: 700, color: T.text, textTransform: "uppercase" }}>
                                        Syndicate Term Sheet
                                    </span>
                                </div>
                                <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12 }}>
                                    {[
                                        { label: "Total Investment", value: `₹${(combinedTermSheet.amount / 10000000).toFixed(2)} Cr`, color: T.green },
                                        { label: "Post-Money Valuation", value: `₹${(combinedTermSheet.post_money_val / 10000000).toFixed(2)} Cr`, color: T.text },
                                        { label: "Equity Dilution", value: `${combinedTermSheet.equity_dilution}%`, color: T.text },
                                        { label: "Instrument", value: combinedTermSheet.instrument, color: T.text },
                                    ].map(item => (
                                        <div key={item.label} style={{
                                            background: T.surface, border: `1px solid ${T.border}`, borderRadius: 12,
                                            padding: "14px 16px",
                                        }}>
                                            <div style={{ fontSize: 8, color: T.textDim, letterSpacing: "0.14em", fontWeight: 700, textTransform: "uppercase", marginBottom: 6 }}>
                                                {item.label}
                                            </div>
                                            <div style={{ fontSize: 16, fontFamily: "monospace", fontWeight: 700, color: item.color }}>
                                                {item.value}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* ── Syndicate Investment Report ── */}
                        {report && (
                            <div style={{ marginTop: 32, marginBottom: 32 }}>
                                <div style={{
                                    fontSize: 10, letterSpacing: "0.18em", fontWeight: 700, color: T.textDim,
                                    textTransform: "uppercase", marginBottom: 14, paddingBottom: 10,
                                    borderBottom: `1px solid ${T.border}`
                                }}>
                                    Committee Syndicate Report
                                </div>
                                
                                {/* Executive Summary */}
                                <div style={{
                                    background: T.card,
                                    border: `1px solid ${report.passed ? T.greenBorder : T.redBorder}`,
                                    borderLeft: `4px solid ${report.passed ? T.green : T.red}`,
                                    padding: "24px",
                                    marginBottom: 20,
                                    borderRadius: "12px",
                                }}>
                                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                                        <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800, color: T.text, fontFamily: "Outfit, sans-serif", letterSpacing: "-0.01em" }}>
                                            {report.verdict_title}
                                        </h3>
                                        <span style={{
                                            fontSize: 9, letterSpacing: "0.14em", fontWeight: 800,
                                            color: report.passed ? T.green : T.red,
                                            background: report.passed ? T.greenMuted : T.redMuted,
                                            border: `1px solid ${report.passed ? T.greenBorder : T.redBorder}`, borderRadius: 8,
                                            padding: "3px 10px", textTransform: "uppercase"
                                        }}>
                                            {report.passed ? "APPROVED" : "REJECTED"}
                                        </span>
                                    </div>
                                    <p style={{ margin: 0, fontSize: 12, color: T.textSecond, lineHeight: 1.7 }}>
                                        {report.executive_summary}
                                    </p>
                                </div>

                                {/* Report Tab Headers */}
                                <div style={{
                                    display: "flex", gap: 1, background: T.border,
                                    marginBottom: 16, borderBottom: `1px solid ${T.borderMid}`
                                }}>
                                    {[
                                        { id: "timeline", label: "Timeline Scorecard" },
                                        { id: "evidence", label: "Evidence & Citations" },
                                        { id: "strengths", label: "Strengths & Gaps" },
                                        { id: "recommendations", label: "Recommendations" }
                                    ].map(tab => {
                                        const active = reportTab === tab.id;
                                        return (
                                            <button
                                                key={tab.id}
                                                type="button"
                                                onClick={() => setReportTab(tab.id)}
                                                style={{
                                                    flex: 1, padding: "12px 16px", background: active ? T.surface : "none",
                                                    border: "none", borderBottom: active ? `2px solid ${T.gold}` : "none",
                                                    color: active ? T.text : T.textSecond, fontSize: 10,
                                                    letterSpacing: "0.08em", fontWeight: 700, textTransform: "uppercase",
                                                    cursor: "pointer", transition: "all 0.15s", borderRadius: "12px"
                                                }}
                                            >
                                                {tab.label}
                                            </button>
                                        );
                                    })}
                                </div>

                                {/* Tab Contents */}
                                <div style={{ minHeight: 200 }}>
                                    {/* Timeline Scorecard */}
                                    {reportTab === "timeline" && evaluations && evaluations.length > 0 && (
                                        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                                            {evaluations.map((ev, index) => {
                                                const j = JUDGES[ev.judge_id];
                                                const c = JUDGE_COLORS[ev.judge_id];
                                                return (
                                                    <div key={index} style={{
                                                        background: T.card, border: `1px solid ${T.borderMid}`,
                                                        padding: "18px 20px", borderRadius: "12px"
                                                    }}>
                                                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, paddingBottom: 8, borderBottom: `1px solid ${T.border}` }}>
                                                            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                                                <div style={{ width: 28, height: 28, overflow: "hidden", border: `1px solid ${c.border}`, borderRadius: 12 }}>
                                                                    <img src={j?.avatar} alt={j?.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                                                                </div>
                                                                <div>
                                                                    <span style={{ fontSize: 11, fontWeight: 700, color: T.text }}>{j?.name}</span>
                                                                    <span style={{ fontSize: 9, color: T.textDim, marginLeft: 8 }}>{j?.specialty}</span>
                                                                </div>
                                                            </div>
                                                            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                                                <span style={{ fontSize: 9, color: T.textDim }}>Round {ev.round} Score:</span>
                                                                <span style={{
                                                                    fontSize: 12, fontFamily: "monospace", fontWeight: 700,
                                                                    color: ev.score >= 70 ? T.green : ev.score >= 40 ? T.amber : T.red
                                                                }}>{ev.score}/100</span>
                                                            </div>
                                                        </div>
                                                        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                                                            <div>
                                                                <span style={{ display: "block", fontSize: 8, color: T.textDim, letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 4 }}>Question</span>
                                                                <p style={{ margin: 0, fontSize: 11, color: T.textSecond, fontStyle: "italic", lineHeight: 1.55 }}>"{ev.question}"</p>
                                                            </div>
                                                            <div>
                                                                <span style={{ display: "block", fontSize: 8, color: T.textDim, letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 4 }}>Founder Answer</span>
                                                                <p style={{ margin: 0, fontSize: 11, color: T.text, lineHeight: 1.55 }}>{ev.answer}</p>
                                                            </div>
                                                            <div style={{ background: T.surface, border: `1px solid ${T.border}`, padding: "8px 12px", marginTop: 4, borderRadius: "12px" }}>
                                                                <span style={{ display: "block", fontSize: 8, color: c.accent, letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 2 }}>Judge Critique (Evidence)</span>
                                                                <p style={{ margin: 0, fontSize: 11, color: T.textSecond, lineHeight: 1.55 }}>{ev.evaluation}</p>
                                                            </div>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}

                                    {/* Evidence & Citations */}
                                    {reportTab === "evidence" && report.evidence_points && (
                                        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                                            {report.evidence_points.map((pt: any, index: number) => {
                                                const jId = Object.keys(JUDGES).find(k => JUDGES[k].name === pt.judge) || "vikram";
                                                const c = JUDGE_COLORS[jId];
                                                return (
                                                    <div key={index} style={{
                                                        background: T.card, border: `1px solid ${T.borderMid}`,
                                                        borderLeft: `3px solid ${c.accent}`,
                                                        padding: "16px 20px", borderRadius: "12px"
                                                    }}>
                                                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                                                            <span style={{ fontSize: 9, letterSpacing: "0.1em", fontWeight: 700, color: c.accent, textTransform: "uppercase" }}>
                                                                {pt.judge} · Round {pt.round} Evidence
                                                            </span>
                                                        </div>
                                                        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                                                            <div style={{ fontSize: 12, fontWeight: 600, color: T.text }}>
                                                                {pt.statement}
                                                            </div>
                                                            <p style={{ margin: 0, fontSize: 11, color: T.textSecond, lineHeight: 1.6 }}>
                                                                {pt.explanation}
                                                            </p>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}

                                    {/* Strengths & Gaps */}
                                    {reportTab === "strengths" && (
                                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
                                            <div style={{
                                                background: T.card, border: `1px solid ${T.greenBorder}`,
                                                borderTop: `3px solid ${T.green}`, padding: "20px", borderRadius: "12px"
                                            }}>
                                                <h4 style={{ margin: "0 0 14px", fontSize: 12, fontWeight: 800, color: T.green, letterSpacing: "0.08em", textTransform: "uppercase" }}>
                                                    Key Strengths
                                                </h4>
                                                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: T.textSecond, display: "flex", flexDirection: "column", gap: 10, lineHeight: 1.6 }}>
                                                    {report.strengths && report.strengths.map((str: string, index: number) => (
                                                        <li key={index}>{str}</li>
                                                    ))}
                                                </ul>
                                            </div>
                                            <div style={{
                                                background: T.card, border: `1px solid ${T.redBorder}`,
                                                borderTop: `3px solid ${T.red}`, padding: "20px", borderRadius: "12px"
                                            }}>
                                                <h4 style={{ margin: "0 0 14px", fontSize: 12, fontWeight: 800, color: T.red, letterSpacing: "0.08em", textTransform: "uppercase" }}>
                                                    Critical Gaps
                                                </h4>
                                                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: T.textSecond, display: "flex", flexDirection: "column", gap: 10, lineHeight: 1.6 }}>
                                                    {report.weaknesses && report.weaknesses.map((weak: string, index: number) => (
                                                        <li key={index}>{weak}</li>
                                                    ))}
                                                </ul>
                                            </div>
                                        </div>
                                    )}

                                    {/* Recommendations */}
                                    {reportTab === "recommendations" && report.recommendations && (
                                        <div style={{
                                            background: T.card, border: `1px solid ${T.borderMid}`,
                                            padding: "24px 28px", borderRadius: "12px"
                                        }}>
                                            <h4 style={{ margin: "0 0 18px", fontSize: 12, fontWeight: 800, color: T.gold, letterSpacing: "0.1em", textTransform: "uppercase" }}>
                                                Syndicate Next Steps
                                            </h4>
                                            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                                                {report.recommendations.map((rec: string, index: number) => (
                                                    <div key={index} style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
                                                        <div style={{
                                                            width: 20, height: 20, background: T.goldMuted, border: `1px solid ${T.goldBorder}`, borderRadius: 12,
                                                            display: "flex", alignItems: "center", justifyContent: "center",
                                                            fontSize: 10, fontFamily: "monospace", fontWeight: 700, color: T.gold, flexShrink: 0
                                                        }}>
                                                            {index + 1}
                                                        </div>
                                                        <p style={{ margin: 0, fontSize: 12, color: T.text, lineHeight: 1.6 }}>
                                                            {rec}
                                                        </p>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}

                        <div style={{ display: "flex", justifyContent: "center", paddingTop: 8 }}>
                            <button
                                onClick={handleRestart}
                                style={{
                                    background: "none", border: `1px solid ${T.borderStrong}`, borderRadius: 12,
                                    color: T.textSecond, padding: "11px 24px", cursor: "pointer",
                                    fontSize: 10, letterSpacing: "0.14em", fontWeight: 700, textTransform: "uppercase",
                                }}
                            >
                                New Submission
                            </button>
                        </div>
                    </motion.div>
                )}

                {/* stage layout, waveform animation & spin keyframe */}
                <style>{`
                    @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
                    @keyframes grillerWavePulse {
                        0%, 100% { transform: scaleY(0.55); }
                        50% { transform: scaleY(1.18); }
                    }
                    .griller-stage-grid {
                        display: grid;
                        grid-template-columns: minmax(0, 1fr) 370px;
                        gap: 20px;
                        align-items: stretch;
                    }
                    .griller-judges-row {
                        display: grid;
                        grid-template-columns: repeat(3, minmax(0, 1fr));
                        gap: 16px;
                    }
                    .griller-wave-bar {
                        transition: height 0.25s ease, opacity 0.25s ease;
                    }
                    .griller-wave-bar.active {
                        animation: grillerWavePulse 0.75s ease-in-out infinite;
                    }
                    .griller-wave-bar.thinking {
                        animation: grillerWavePulse 1.4s ease-in-out infinite;
                    }
                    @media (max-width: 1080px) {
                        .griller-stage-grid {
                            grid-template-columns: 1fr;
                        }
                    }
                    @media (max-width: 680px) {
                        .griller-judges-row {
                            grid-template-columns: 1fr;
                        }
                    }
                `}</style>
            </div>
        </DashboardLayout>
    );
}
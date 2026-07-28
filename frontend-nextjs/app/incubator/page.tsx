"use client";
import React, { useState, useEffect, useRef, useCallback } from "react";
import { motion, AnimatePresence, useMotionValue, useTransform, PanInfo } from "framer-motion";
import {
    Star, Share2, Rocket, Plus, X, Github, ExternalLink,
    RefreshCw, Info, ArrowRight, ChevronDown, Bookmark,
    MessageCircle, Send, MoreHorizontal, Volume2, VolumeX
} from "lucide-react";
import Link from "next/link";
import { useAuth } from "@/hooks/useAuth";
import { apiFetch } from "@/lib/api";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { toast, ToastProvider } from "@/components/ui/Toast";

// ─── Design Tokens ─────────────────────────────────────────────────────────────
const T = {
    gold:       "#F5C563",
    goldFaint:  "#F5C56315",
    goldBorder: "#F5C56335",
    text:       "var(--text-primary,  #EDEAE3)",
    textMuted:  "var(--text-secondary, #9299B0)",
    textDim:    "var(--text-tertiary,  #3D4258)",
    border:     "rgba(255,255,255,0.06)",
    borderMid:  "rgba(255,255,255,0.11)",
    surface:    "var(--surface-1, #0C0F1A)",
    card:       "var(--card-bg,   #0A0D16)",
    surface2:   "var(--surface-2, #12151F)",
    surface3:   "var(--surface-3, #181C28)",
    mono:       "'DM Mono', 'Fira Mono', monospace",
    heading:    "'Outfit', system-ui, sans-serif",
};

// ─── Types ─────────────────────────────────────────────────────────────────────
interface POCItem {
    id: string;
    title: string;
    description: string;
    tags: string[];
    author_id: string;
    author_name: string;
    upvotes: number;
    demo_url?: string;
    github_url?: string;
    stage: string;
    seeking: string;
    created_at: string;
}

// ─── Video helpers ─────────────────────────────────────────────────────────────
const getYoutubeId = (url: string) => {
    const m = url.match(/^.*(youtu\.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=|shorts\/)([^#&?]*).*/);
    return m && m[2].length === 11 ? m[2] : null;
};
const getVimeoId = (url: string) => {
    const m = url.match(/vimeo\.com\/(?:channels\/(?:\w+\/)?|groups\/[^/]*\/videos\/|video\/|)(\d+)/);
    return m ? m[1] : null;
};
const getLoomId = (url: string) => {
    const m = url.match(/loom\.com\/(?:share|embed)\/([a-zA-Z0-9]+)/);
    return m ? m[1] : null;
};
const isDirectVideo = (url: string) => {
    const c = url.split("?")[0].split("#")[0];
    return [".mp4", ".webm", ".ogg"].some(e => c.endsWith(e));
};
const isImage = (url: string) => {
    const c = url.split("?")[0].split("#")[0].toLowerCase();
    return [".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg"].some(e => c.endsWith(e));
};

// ─── Shared field/input styles ─────────────────────────────────────────────────
const inputStyle: React.CSSProperties = {
    backgroundColor: T.surface3,
    border: `1px solid ${T.borderMid}`,
    color: T.text,
    outline: "none",
    borderRadius: 0,
    width: "100%",
    fontSize: "13px",
    padding: "10px 14px",
    boxSizing: "border-box",
};

function Field({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <div className="flex flex-col gap-1.5">
            <label className="text-[10px] font-semibold tracking-widest uppercase" style={{ color: T.textMuted }}>
                {label}
            </label>
            {children}
        </div>
    );
}

// ─── Avatar placeholder ────────────────────────────────────────────────────────
function Avatar({ name, size = 40 }: { name: string; size?: number }) {
    const initials = name.slice(0, 2).toUpperCase();
    return (
        <div
            className="flex items-center justify-center font-bold text-black shrink-0"
            style={{
                width: size,
                height: size,
                borderRadius: "50%",
                background: `linear-gradient(135deg, ${T.gold}, #E8A825)`,
                fontSize: size * 0.35,
                letterSpacing: "0.02em",
            }}
        >
            {initials}
        </div>
    );
}

// ─── Stage colour coding ────────────────────────────────────────────────────────
const stageColor: Record<string, string> = {
    idea:       "#6B8CFF",
    prototype:  "#F5C563",
    mvp:        "#5BAF85",
    funded:     "#FF6B6B",
};

// ─── Ambient background (no video) ────────────────────────────────────────────
function AmbientBackground({ seed }: { seed: string }) {
    // deterministic colour from seed string
    const hue = seed.split("").reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
    return (
        <div className="absolute inset-0 overflow-hidden">
            <div
                className="absolute inset-0"
                style={{ background: `linear-gradient(160deg, #050810 0%, #0a0d1a 60%, #050810 100%)` }}
            />
            <motion.div
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 0.18, scale: 1.1 }}
                transition={{ duration: 1.5, ease: "easeOut" }}
                className="absolute"
                style={{
                    width: "70%",
                    height: "70%",
                    borderRadius: "50%",
                    top: "15%",
                    left: "15%",
                    background: `radial-gradient(circle, hsl(${hue},70%,55%) 0%, transparent 70%)`,
                    filter: "blur(60px)",
                }}
            />
            <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 0.08 }}
                transition={{ duration: 2, delay: 0.3 }}
                className="absolute inset-0"
                style={{
                    background: `repeating-linear-gradient(
                        0deg,
                        transparent,
                        transparent 2px,
                        rgba(255,255,255,0.015) 2px,
                        rgba(255,255,255,0.015) 4px
                    )`,
                }}
            />
        </div>
    );
}

// ─── Single reel card ─────────────────────────────────────────────────────────
function ReelCard({
    poc,
    campaigns,
    isActive,
    starred,
    onUpvote,
    onShare,
}: {
    poc: POCItem;
    campaigns: any[];
    isActive: boolean;
    starred: boolean;
    onUpvote: () => void;
    onShare: () => void;
}) {
    const [expanded, setExpanded] = useState(false);
    const [muted, setMuted] = useState(true);
    const videoRef = useRef<HTMLVideoElement>(null);

    // Pause/play based on active state
    useEffect(() => {
        if (videoRef.current) {
            if (isActive) videoRef.current.play().catch(() => {});
            else { videoRef.current.pause(); videoRef.current.currentTime = 0; }
        }
    }, [isActive]);

    const matchingCampaign = campaigns.find(
        c => c.owner_id === String(poc.author_id) || c.owner_name === poc.author_name
    );

    const stage = poc.stage || "idea";
    const accentColor = stageColor[stage] ?? T.gold;

    // Render video/iframe background
    const renderMedia = () => {
        if (!poc.demo_url) return <AmbientBackground seed={poc.id + poc.title} />;

        const youtubeId = getYoutubeId(poc.demo_url);
        if (youtubeId) return (
            <>
                <AmbientBackground seed={poc.id} />
                <iframe
                    src={`https://www.youtube-nocookie.com/embed/${youtubeId}?autoplay=1&mute=1&loop=1&playlist=${youtubeId}&controls=0&modestbranding=1&rel=0&iv_load_policy=3&showinfo=0`}
                    className="absolute inset-0 w-full h-full border-none"
                    style={{ pointerEvents: "none" }}
                    allow="autoplay; encrypted-media"
                    title="Demo"
                />
            </>
        );

        const vimeoId = getVimeoId(poc.demo_url);
        if (vimeoId) return (
            <>
                <AmbientBackground seed={poc.id} />
                <iframe
                    src={`https://player.vimeo.com/video/${vimeoId}?autoplay=1&loop=1&muted=1&background=1`}
                    className="absolute inset-0 w-full h-full border-none"
                    style={{ pointerEvents: "none" }}
                    allow="autoplay; fullscreen"
                    title="Demo"
                />
            </>
        );

        const loomId = getLoomId(poc.demo_url);
        if (loomId) return (
            <>
                <AmbientBackground seed={poc.id} />
                <iframe
                    src={`https://www.loom.com/embed/${loomId}?autoplay=1&mute=1&loop=1`}
                    className="absolute inset-0 w-full h-full border-none"
                    style={{ pointerEvents: "none" }}
                    allowFullScreen
                    title="Demo"
                />
            </>
        );

        if (isDirectVideo(poc.demo_url)) return (
            <video
                ref={videoRef}
                src={poc.demo_url}
                autoPlay={isActive}
                loop
                muted={muted}
                playsInline
                className="absolute inset-0 w-full h-full object-cover"
            />
        );

        if (isImage(poc.demo_url)) return (
            <img
                src={poc.demo_url}
                alt={poc.title}
                className="absolute inset-0 w-full h-full object-cover"
            />
        );

        return <AmbientBackground seed={poc.id} />;
    };

    const hasDirectVideo = poc.demo_url && isDirectVideo(poc.demo_url);

    return (
        <div className="relative w-full h-full overflow-hidden select-none" style={{ backgroundColor: "#000" }}>
            {/* ── Media layer ── */}
            {renderMedia()}

            {/* ── Gradient scrim ── */}
            <div
                className="absolute inset-0 pointer-events-none"
                style={{
                    background: `
                        linear-gradient(to top,  rgba(0,0,0,0.95) 0%, rgba(0,0,0,0.6) 35%, transparent 65%),
                        linear-gradient(to bottom, rgba(0,0,0,0.5) 0%, transparent 20%)
                    `,
                }}
            />

            {/* ── Top bar: stage badge + mute ── */}
            <div className="absolute top-0 left-0 right-0 flex items-center justify-between px-4 pt-4 z-20">
                <span
                    className="text-[10px] font-bold tracking-widest uppercase px-3 py-1.5"
                    style={{
                        backgroundColor: `${accentColor}22`,
                        border: `1px solid ${accentColor}55`,
                        color: accentColor,
                    }}
                >
                    {stage}
                </span>

                {hasDirectVideo && (
                    <button
                        onClick={() => setMuted(m => !m)}
                        className="w-9 h-9 flex items-center justify-center cursor-pointer transition-all"
                        style={{
                            backgroundColor: "rgba(0,0,0,0.5)",
                            backdropFilter: "blur(8px)",
                            border: `1px solid ${T.borderMid}`,
                            color: "#fff",
                            borderRadius: "50%",
                        }}
                    >
                        {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
                    </button>
                )}
            </div>

            {/* ── Right action rail (Instagram-style) ── */}
            <div
                className="absolute right-3 flex flex-col items-center gap-5 z-20"
                style={{ bottom: "100px" }}
            >
                {/* Upvote */}
                <div className="flex flex-col items-center gap-1">
                    <motion.button
                        whileTap={{ scale: 0.8 }}
                        onClick={onUpvote}
                        className="w-12 h-12 flex items-center justify-center cursor-pointer"
                        style={{
                            background: "none",
                            border: "none",
                            color: starred ? T.gold : "#fff",
                        }}
                    >
                        <Star size={28} fill={starred ? T.gold : "none"} strokeWidth={1.8} />
                    </motion.button>
                    <span
                        className="text-xs font-bold"
                        style={{ color: "#fff", textShadow: "0 1px 4px rgba(0,0,0,0.8)", fontFamily: T.mono }}
                    >
                        {poc.upvotes}
                    </span>
                </div>

                {/* Share */}
                <div className="flex flex-col items-center gap-1">
                    <motion.button
                        whileTap={{ scale: 0.85 }}
                        onClick={onShare}
                        className="w-12 h-12 flex items-center justify-center cursor-pointer"
                        style={{ background: "none", border: "none", color: "#fff" }}
                    >
                        <Send size={24} strokeWidth={1.8} />
                    </motion.button>
                    <span
                        className="text-xs font-bold"
                        style={{ color: "#fff", textShadow: "0 1px 4px rgba(0,0,0,0.8)" }}
                    >
                        Share
                    </span>
                </div>

                {/* Bookmark / Save */}
                <div className="flex flex-col items-center gap-1">
                    <motion.button
                        whileTap={{ scale: 0.85 }}
                        className="w-12 h-12 flex items-center justify-center cursor-pointer"
                        style={{ background: "none", border: "none", color: "#fff" }}
                    >
                        <Bookmark size={24} strokeWidth={1.8} />
                    </motion.button>
                </div>

                {/* Author avatar (Instagram puts it here too) */}
                <div className="flex flex-col items-center gap-0" style={{ marginTop: 4 }}>
                    <div style={{ border: `2px solid ${T.gold}`, borderRadius: "50%", padding: 2 }}>
                        <Avatar name={poc.author_name} size={38} />
                    </div>
                    <div
                        className="w-5 h-5 flex items-center justify-center -mt-2.5"
                        style={{
                            backgroundColor: T.gold,
                            borderRadius: "50%",
                            border: "2px solid #000",
                        }}
                    >
                        <Plus size={11} strokeWidth={3} color="#000" />
                    </div>
                </div>
            </div>

            {/* ── Bottom content overlay ── */}
            <div className="absolute bottom-0 left-0 right-16 px-4 pb-5 z-20 flex flex-col gap-2.5">
                {/* Author + Seeking badge row */}
                <div className="flex items-center gap-2.5">
                    <span className="text-sm font-bold" style={{ color: "#fff" }}>
                        @{poc.author_name}
                    </span>
                    <span
                        className="text-[10px] font-bold tracking-widest uppercase px-2 py-0.5"
                        style={{
                            backgroundColor: T.goldFaint,
                            border: `1px solid ${T.goldBorder}`,
                            color: T.gold,
                        }}
                    >
                        {poc.seeking}
                    </span>
                </div>

                {/* Title */}
                <h2
                    className="text-xl font-bold leading-snug"
                    style={{ color: "#fff", fontFamily: T.heading, textShadow: "0 2px 12px rgba(0,0,0,0.5)" }}
                >
                    {poc.title}
                </h2>

                {/* Description (expandable) */}
                <div className="relative">
                    <p
                        className="text-[13px] leading-relaxed"
                        style={{
                            color: "rgba(255,255,255,0.8)",
                            display: "-webkit-box",
                            WebkitLineClamp: expanded ? "none" : 2,
                            WebkitBoxOrient: "vertical" as any,
                            overflow: "hidden",
                        }}
                    >
                        {poc.description}
                    </p>
                    {!expanded && poc.description.length > 80 && (
                        <button
                            onClick={() => setExpanded(true)}
                            className="text-[13px] font-semibold cursor-pointer ml-1"
                            style={{ color: "rgba(255,255,255,0.5)", background: "none", border: "none" }}
                        >
                            more
                        </button>
                    )}
                </div>

                {/* Tags */}
                {poc.tags?.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                        {poc.tags.slice(0, 4).map(tag => (
                            <span
                                key={tag}
                                className="text-[11px] font-semibold"
                                style={{ color: T.gold }}
                            >
                                #{tag}
                            </span>
                        ))}
                    </div>
                )}

                {/* Link row */}
                <div className="flex items-center gap-4 mt-1">
                    {poc.demo_url && (
                        <a
                            href={poc.demo_url}
                            target="_blank"
                            rel="noreferrer"
                            className="flex items-center gap-1.5 text-xs font-bold"
                            style={{ color: T.gold }}
                        >
                            <ExternalLink size={11} /> Live Demo
                        </a>
                    )}
                    {poc.github_url && (
                        <a
                            href={poc.github_url}
                            target="_blank"
                            rel="noreferrer"
                            className="flex items-center gap-1.5 text-xs font-bold"
                            style={{ color: "rgba(255,255,255,0.55)" }}
                        >
                            <Github size={11} /> Source
                        </a>
                    )}
                    {matchingCampaign && (
                        <Link
                            href={`/funding/${matchingCampaign.id ?? matchingCampaign._id}`}
                            className="flex items-center gap-1.5 text-xs font-bold ml-auto"
                            style={{ color: T.gold }}
                        >
                            <ArrowRight size={11} /> Funding Pitch
                        </Link>
                    )}
                </div>
            </div>
        </div>
    );
}

// ─── Progress dots ──────────────────────────────────────────────────────────────
function ProgressDots({ total, current }: { total: number; current: number }) {
    const visible = 5;
    const half = Math.floor(visible / 2);
    let start = Math.max(0, current - half);
    let end = Math.min(total - 1, start + visible - 1);
    start = Math.max(0, end - visible + 1);

    return (
        <div className="flex items-center gap-1">
            {Array.from({ length: end - start + 1 }, (_, i) => {
                const idx = start + i;
                const isActive = idx === current;
                const dist = Math.abs(idx - current);
                const scale = isActive ? 1 : dist === 1 ? 0.7 : 0.5;
                return (
                    <motion.div
                        key={idx}
                        animate={{ scale, opacity: isActive ? 1 : 0.35 }}
                        transition={{ duration: 0.2 }}
                        style={{
                            width: isActive ? 20 : 6,
                            height: 4,
                            backgroundColor: isActive ? T.gold : "#fff",
                            borderRadius: 2,
                        }}
                    />
                );
            })}
        </div>
    );
}

// ─── Main page ─────────────────────────────────────────────────────────────────
export default function IncubatorPage() {
    const { user } = useAuth();
    const [mounted,      setMounted]      = useState(false);
    const [pocs,         setPocs]         = useState<POCItem[]>([]);
    const [campaigns,    setCampaigns]    = useState<any[]>([]);
    const [currentIndex, setCurrentIndex] = useState(0);
    const [loading,      setLoading]      = useState(true);
    const [starredIds,   setStarredIds]   = useState<Set<string>>(new Set());
    const [showModal,    setShowModal]    = useState(false);

    // Form state
    const [title,       setTitle]       = useState("");
    const [description, setDescription] = useState("");
    const [tags,        setTags]        = useState("");
    const [selectedThumbnail, setSelectedThumbnail] = useState<File | null>(null);
    const [githubUrl,   setGithubUrl]   = useState("");
    const [stage,       setStage]       = useState("idea");
    const [seeking,     setSeeking]     = useState("investment");
    const [submitting,  setSubmitting]  = useState(false);

    const uploadToS3 = async (file: File): Promise<string> => {
        const postData = await apiFetch("/community/upload-url", {
            method: "POST",
            body: JSON.stringify({
                file_name: file.name,
                content_type: file.type || "application/octet-stream",
                file_type: file.type.startsWith("video/") ? "file" : "image",
            }),
        });

        const formData = new FormData();
        Object.entries(postData.fields as Record<string, string>).forEach(([key, value]) => {
            formData.append(key, value);
        });
        formData.append("file", file);

        const s3Response = await fetch(postData.url, {
            method: "POST",
            body: formData,
        });

        if (!s3Response.ok && s3Response.status !== 204) {
            const errorText = await s3Response.text().catch(() => "Unknown S3 error");
            throw new Error(`S3 upload failed (${s3Response.status}): ${errorText}`);
        }

        return postData.public_url;
    };

    // Drag/swipe state
    const dragY       = useMotionValue(0);
    const containerRef = useRef<HTMLDivElement>(null);

    // ── Data ───────────────────────────────────────────────────────────────────
    const fetchPOCs = async () => {
        setLoading(true);
        try {
            const data = await apiFetch("/pocs/");
            setPocs(data);
            setCurrentIndex(0);
        } catch (err: any) {
            toast("error", "Failed to load feed", err.message || "Please try again.");
        } finally {
            setLoading(false);
        }
    };

    const fetchCampaigns = async () => {
        try { setCampaigns(await apiFetch("/funding/campaigns")); }
        catch { /* non-critical */ }
    };

    useEffect(() => {
        setMounted(true);
        fetchPOCs();
        fetchCampaigns();
    }, []);

    // ── Keyboard ───────────────────────────────────────────────────────────────
    useEffect(() => {
        const handler = (e: KeyboardEvent) => {
            if (showModal) return;
            if (e.key === "ArrowDown" || e.key === "s") { e.preventDefault(); goNext(); }
            if (e.key === "ArrowUp"   || e.key === "w") { e.preventDefault(); goPrev(); }
        };
        window.addEventListener("keydown", handler);
        return () => window.removeEventListener("keydown", handler);
    }, [pocs.length, currentIndex, showModal]);

    const goNext = useCallback(() => {
        if (currentIndex < pocs.length - 1) setCurrentIndex(i => i + 1);
        else toast("info", "End of feed", "You've seen all projects.");
    }, [currentIndex, pocs.length]);

    const goPrev = useCallback(() => {
        if (currentIndex > 0) setCurrentIndex(i => i - 1);
    }, [currentIndex]);

    // ── Swipe / drag end ───────────────────────────────────────────────────────
    const handleDragEnd = (_: any, info: PanInfo) => {
        const threshold = 60;
        if (info.offset.y < -threshold) goNext();
        else if (info.offset.y > threshold) goPrev();
    };

    // ── Actions ────────────────────────────────────────────────────────────────
    const handleUpvote = async (pocId: string) => {
        try {
            const res   = await apiFetch(`/pocs/${pocId}/upvote`, { method: "POST" });
            const added = res.action === "added";
            setStarredIds(prev => {
                const next = new Set(prev);
                added ? next.add(pocId) : next.delete(pocId);
                return next;
            });
            setPocs(prev => prev.map(p =>
                p.id === pocId ? { ...p, upvotes: added ? p.upvotes + 1 : p.upvotes - 1 } : p
            ));
            toast("success", added ? "Project supported" : "Support withdrawn", "");
        } catch (err: any) {
            toast("error", "Action failed", err.message || "Could not submit vote.");
        }
    };

    const handleShare = (poc: POCItem) => {
        if (navigator?.clipboard) {
            navigator.clipboard.writeText(`${window.location.origin}/incubator?id=${poc.id}`);
            toast("success", "Link copied", "Share this project with your network.");
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!title.trim() || !description.trim()) {
            toast("error", "Required fields missing", "Title and description are required.");
            return;
        }
        setSubmitting(true);
        try {
            let uploadedUrl: string | undefined = undefined;
            if (selectedThumbnail) {
                uploadedUrl = await uploadToS3(selectedThumbnail);
            }

            await apiFetch("/pocs/", {
                method: "POST",
                body: JSON.stringify({
                    title: title.trim(), description: description.trim(),
                    tags: tags.split(",").map(t => t.trim()).filter(Boolean),
                    demo_url: uploadedUrl || undefined,
                    github_url: githubUrl.trim() || undefined,
                    stage, seeking,
                }),
            });
            toast("success", "Project published", "Your project is now live in the Incubator.");
            setShowModal(false);
            setTitle(""); setDescription(""); setTags("");
            setSelectedThumbnail(null); setGithubUrl("");
            setStage("idea"); setSeeking("investment");
            await fetchPOCs();
        } catch (err: any) {
            toast("error", "Publish failed", err.message || "Could not publish your project.");
        } finally {
            setSubmitting(false);
        }
    };

    if (!mounted) return null;
    const poc = pocs[currentIndex];

    return (
        <DashboardLayout>
            <ToastProvider />

            {/*
              ── Outer shell: full-height, phone-aspect immersive container
              ─  Max width ~420px (portrait phone ratio) centred in the dashboard
            */}
            <div
                className="flex flex-col items-center w-full"
                style={{ minHeight: "calc(100vh - 80px)", backgroundColor: T.surface }}
            >
                {/* ── Reel frame ── */}
                <div
                    ref={containerRef}
                    className="relative overflow-hidden"
                    style={{
                        width: "100%",
                        maxWidth: 420,
                        height: "calc(100vh - 80px)",
                        maxHeight: 860,
                        backgroundColor: "#000",
                        // Subtle gold outline like a phone bezel
                        boxShadow: `0 0 0 1px ${T.goldBorder}, 0 32px 80px rgba(0,0,0,0.8)`,
                    }}
                >
                    {/* Loading */}
                    {loading && (
                        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 z-30" style={{ backgroundColor: "#000" }}>
                            <RefreshCw size={28} className="animate-spin" style={{ color: T.gold }} />
                            <p className="text-xs font-semibold tracking-widest uppercase" style={{ color: T.textMuted }}>
                                Loading projects…
                            </p>
                        </div>
                    )}

                    {/* Empty */}
                    {!loading && pocs.length === 0 && (
                        <div className="absolute inset-0 flex items-center justify-center z-30" style={{ backgroundColor: "#050810" }}>
                            <div className="flex flex-col items-center text-center gap-5 px-8">
                                <div
                                    className="w-16 h-16 flex items-center justify-center"
                                    style={{ backgroundColor: T.goldFaint, border: `1px solid ${T.goldBorder}` }}
                                >
                                    <Rocket size={28} style={{ color: T.gold }} />
                                </div>
                                <div>
                                    <h3 className="text-lg font-bold mb-1" style={{ color: "#fff" }}>No projects yet</h3>
                                    <p className="text-sm" style={{ color: T.textMuted }}>
                                        Be the first to showcase your proof-of-concept.
                                    </p>
                                </div>
                                <button
                                    onClick={() => setShowModal(true)}
                                    className="px-8 h-11 text-xs font-bold tracking-wider uppercase cursor-pointer hover:brightness-110 border-none"
                                    style={{ backgroundColor: T.gold, color: "#000" }}
                                >
                                    Submit First Project
                                </button>
                            </div>
                        </div>
                    )}

                    {/* Feed */}
                    {!loading && pocs.length > 0 && (
                        <>
                            {/* Swipeable card stack */}
                            <AnimatePresence mode="wait">
                                <motion.div
                                    key={currentIndex}
                                    initial={{ opacity: 0, y: 40 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, y: -40 }}
                                    transition={{ duration: 0.28, ease: [0.25, 0.46, 0.45, 0.94] }}
                                    drag="y"
                                    dragConstraints={{ top: 0, bottom: 0 }}
                                    dragElastic={0.2}
                                    onDragEnd={handleDragEnd}
                                    className="absolute inset-0 cursor-grab active:cursor-grabbing"
                                    style={{ touchAction: "pan-y" }}
                                >
                                    <ReelCard
                                        poc={poc}
                                        campaigns={campaigns}
                                        isActive={true}
                                        starred={starredIds.has(poc.id)}
                                        onUpvote={() => handleUpvote(poc.id)}
                                        onShare={() => handleShare(poc)}
                                    />
                                </motion.div>
                            </AnimatePresence>

                            {/* ── Top HUD (progress + header) ── */}
                            <div
                                className="absolute top-0 left-0 right-0 z-30 flex flex-col gap-2 px-4 pt-3 pointer-events-none"
                                style={{ background: "linear-gradient(to bottom, rgba(0,0,0,0.6) 0%, transparent 100%)" }}
                            >
                                {/* Progress dots */}
                                <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-1.5">
                                        <Rocket size={13} style={{ color: T.gold }} />
                                        <span
                                            className="text-[11px] font-bold tracking-widest uppercase"
                                            style={{ color: "rgba(255,255,255,0.9)", fontFamily: T.heading }}
                                        >
                                            Incubator
                                        </span>
                                    </div>
                                    <ProgressDots total={pocs.length} current={currentIndex} />
                                    <span
                                        className="text-[10px] font-semibold tabular-nums"
                                        style={{ color: "rgba(255,255,255,0.4)", fontFamily: T.mono }}
                                    >
                                        {currentIndex + 1}/{pocs.length}
                                    </span>
                                </div>
                            </div>

                            {/* ── Bottom navigation hint ── */}
                            {currentIndex < pocs.length - 1 && (
                                <motion.div
                                    className="absolute left-1/2 z-30 flex flex-col items-center gap-1 pointer-events-none"
                                    style={{ bottom: 12, transform: "translateX(-50%)" }}
                                    animate={{ y: [0, 5, 0] }}
                                    transition={{ repeat: Infinity, duration: 1.8, ease: "easeInOut" }}
                                >
                                    <ChevronDown size={18} style={{ color: "rgba(255,255,255,0.3)" }} />
                                </motion.div>
                            )}
                        </>
                    )}

                    {/* ── Floating action button ── */}
                    <motion.button
                        whileHover={{ scale: 1.05 }}
                        whileTap={{ scale: 0.95 }}
                        onClick={() => setShowModal(true)}
                        className="absolute z-30 flex items-center gap-2 cursor-pointer"
                        style={{
                            bottom: 20,
                            right: 16,
                            backgroundColor: T.gold,
                            color: "#000",
                            border: "none",
                            borderRadius: 0,
                            padding: "10px 16px",
                            fontSize: 11,
                            fontWeight: 800,
                            letterSpacing: "0.1em",
                            textTransform: "uppercase",
                            display: loading ? "none" : "flex",
                        }}
                    >
                        <Plus size={13} strokeWidth={2.5} />
                        Submit
                    </motion.button>
                </div>

                {/* ── Below-frame keyboard hint (desktop) ── */}
                <p
                    className="mt-3 text-[10px] font-medium tracking-wider hidden sm:block"
                    style={{ color: T.textDim, fontFamily: T.mono }}
                >
                    ↑ ↓ to navigate · drag to swipe
                </p>
            </div>

            {/* ── Submit modal ── */}
            <AnimatePresence>
                {showModal && (
                    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm">
                        <motion.div
                            initial={{ opacity: 0, y: 40 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: 40 }}
                            transition={{ duration: 0.25, ease: "easeOut" }}
                            className="w-full sm:max-w-[480px] overflow-y-auto"
                            style={{
                                backgroundColor: T.card,
                                border: `1px solid ${T.goldBorder}`,
                                borderBottom: "none",
                                maxHeight: "92vh",
                                // On mobile slides up from bottom; on desktop centered
                                borderRadius: "0",
                            }}
                        >
                            {/* Header */}
                            <div
                                className="sticky top-0 flex items-center justify-between px-6 py-4 border-b z-10"
                                style={{ backgroundColor: T.card, borderColor: T.goldBorder }}
                            >
                                <div className="flex items-center gap-2.5" style={{ color: T.gold }}>
                                    <Rocket size={15} />
                                    <span className="text-xs font-bold tracking-widest uppercase" style={{ fontFamily: T.heading }}>
                                        Submit a Project
                                    </span>
                                </div>
                                <button
                                    onClick={() => setShowModal(false)}
                                    className="w-8 h-8 flex items-center justify-center cursor-pointer"
                                    style={{ backgroundColor: T.surface3, border: `1px solid ${T.borderMid}`, color: T.textMuted }}
                                >
                                    <X size={14} />
                                </button>
                            </div>

                            {/* Form */}
                            <form onSubmit={handleSubmit} className="flex flex-col gap-5 p-6">
                                <Field label="Project title *">
                                    <input type="text" placeholder="e.g. AI Contract Auditor" value={title}
                                        onChange={e => setTitle(e.target.value)} style={inputStyle} required />
                                </Field>

                                <Field label="Description *">
                                    <textarea placeholder="Describe the problem, your approach, and current traction."
                                        value={description} onChange={e => setDescription(e.target.value)}
                                        rows={4} style={{ ...inputStyle, resize: "none" }} required />
                                </Field>

                                <div className="grid grid-cols-2 gap-4">
                                    <Field label="Development stage">
                                        <select value={stage} onChange={e => setStage(e.target.value)}
                                            style={{ ...inputStyle, appearance: "auto" }}>
                                            <option value="idea">Idea</option>
                                            <option value="prototype">Prototype</option>
                                            <option value="mvp">Live MVP</option>
                                            <option value="funded">Seed Funded</option>
                                        </select>
                                    </Field>
                                    <Field label="Seeking">
                                        <select value={seeking} onChange={e => setSeeking(e.target.value)}
                                            style={{ ...inputStyle, appearance: "auto" }}>
                                            <option value="investment">Investment</option>
                                            <option value="co-founder">Co-founder</option>
                                            <option value="mentorship">Mentorship</option>
                                            <option value="partnerships">Partnerships</option>
                                        </select>
                                    </Field>
                                </div>

                                <Field label="Tags (comma-separated)">
                                    <input type="text" placeholder="AI, LegalTech, B2B" value={tags}
                                        onChange={e => setTags(e.target.value)} style={inputStyle} />
                                </Field>

                                <div className="grid grid-cols-2 gap-4">
                                    <Field label="Demo Thumbnail (optional)">
                                        <div className="relative">
                                            <input
                                                type="file"
                                                accept="image/*,video/*"
                                                onChange={e => {
                                                    const file = e.target.files?.[0];
                                                    if (file) setSelectedThumbnail(file);
                                                }}
                                                style={{ display: "none" }}
                                                id="thumbnail-upload"
                                            />
                                            <label
                                                htmlFor="thumbnail-upload"
                                                className="flex items-center justify-center gap-2 cursor-pointer text-xs font-semibold px-4 py-2.5 border transition-all text-center"
                                                style={{
                                                    backgroundColor: T.surface3,
                                                    borderColor: selectedThumbnail ? T.gold : T.borderMid,
                                                    color: selectedThumbnail ? T.gold : T.text,
                                                    width: "100%",
                                                    boxSizing: "border-box"
                                                }}
                                            >
                                                {selectedThumbnail ? selectedThumbnail.name : "Select Asset (Img/Vid)"}
                                            </label>
                                        </div>
                                    </Field>
                                    <Field label="GitHub repo (optional)">
                                        <input type="url" placeholder="https://github.com/…" value={githubUrl}
                                            onChange={e => setGithubUrl(e.target.value)} style={inputStyle} />
                                    </Field>
                                </div>

                                <div
                                    className="flex items-start gap-3 px-4 py-3 border text-[11px] leading-relaxed"
                                    style={{ backgroundColor: T.goldFaint, borderColor: T.goldBorder, color: T.textMuted }}
                                >
                                    <Info size={13} className="shrink-0 mt-px" style={{ color: T.gold }} />
                                    Projects are reviewed through community upvotes before being matched with mentors and investors.
                                </div>

                                <button
                                    type="submit"
                                    disabled={submitting}
                                    className="w-full h-11 text-xs font-bold tracking-wider uppercase cursor-pointer transition-all hover:brightness-110 active:scale-[0.99] disabled:opacity-50 border-none flex items-center justify-center gap-2"
                                    style={{ backgroundColor: T.gold, color: "#000" }}
                                >
                                    {submitting
                                        ? <><RefreshCw size={12} className="animate-spin" /> Publishing…</>
                                        : "Publish to Incubator"
                                    }
                                </button>
                            </form>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </DashboardLayout>
    );
}

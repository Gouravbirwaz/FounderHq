"use client";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { useAuth } from "@/hooks/useAuth";
import { useTheme } from "next-themes";
import {
    MessageCircle, Image as ImageIcon, FileText, Send,
    MoreHorizontal, Heart, MessageSquare, Plus, Filter, Search, User, Paperclip, 
    X, Download, ArrowUpRight, Users, Trash2, RefreshCw
} from "lucide-react";
import { useState, useEffect, useRef } from "react";
import { toast, ToastProvider } from "@/components/ui/Toast";
import { apiFetch } from "@/lib/api";
import * as React from "react";

interface Comment {
    id: string;
    post_id: string;
    author_id: string;
    author_name: string;
    author_role: string;
    content: string;
    timestamp: string;
}

interface Post {
    id: string;
    author_id: string;
    author_name: string;
    author_role: string;
    content: string;
    timestamp: string;
    likes_count: number;
    has_liked: boolean;
    comments_count: number;
    tags: string[];
    has_image: boolean;
    image_alt?: string;
    image_url?: string;
    has_video: boolean;
    video_url?: string;
    has_file: boolean;
    file_name?: string;
    file_url?: string;
    fetched_comments?: Comment[];
    is_comments_open?: boolean;
}

// ─── Design Tokens ────────────────────────────────────────────────────────────
const T = {
    gold:       "var(--accent-violet, #FFFFFF)",
    goldMuted:  "var(--accent-soft, rgba(255,255,255,0.09))",
    goldBorder: "var(--accent-border, rgba(255,255,255,0.28))",
    up:         "#10B981",
    upBg:       "rgba(16, 185, 129,0.08)",
    warn:       "var(--text-secondary, #A1A1AA)",
    warnBg:     "rgba(196,160,58,0.08)",
    neutral:    "#6B7280",
    neutralBg:  "rgba(107,114,128,0.08)",
    text:       "var(--text-primary, #FFFFFF)",
    textMuted:  "var(--text-secondary, #A1A1AA)",
    textDim:    "var(--text-tertiary, #71717A)",
    border:     "var(--border-subtle, rgba(255,255,255,0.07))",
    borderStrong: "var(--border-default, rgba(255,255,255,0.13))",
    surface:    "var(--surface-1, #0C0C0E)",
    card:       "var(--card-bg, #0C0C0E)",
    mono:       "'DM Mono', monospace",
};

// ─── Section Label ────────────────────────────────────────────────────────────
function SectionLabel({ children }: { children: React.ReactNode }) {
    return (
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ width: 2, height: 10, background: T.gold, display: "inline-block", flexShrink: 0 }} />
            <span style={{ fontFamily: T.mono, fontSize: 9, fontWeight: 600, letterSpacing: "0.14em", color: T.textMuted, textTransform: "uppercase" as const }}>
                {children}
            </span>
        </div>
    );
}

export default function CommunityPage() {
    const { user } = useAuth();
    const { resolvedTheme } = useTheme();
    const [mounted, setMounted] = useState(false);
    const [postContent, setPostContent] = useState("");
    const [posts, setPosts] = useState<Post[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState("");

    // Media states
    const [selectedImage, setSelectedImage] = useState<File | null>(null);
    const [selectedFile, setSelectedFile] = useState<File | null>(null);
    const [uploading, setUploading] = useState(false);
    const [uploadProgress, setUploadProgress] = useState(0);
    const [imagePreview, setImagePreview] = useState<string | null>(null);

    // Comment states
    const [activeCommentText, setActiveCommentText] = useState<{ [postId: string]: string }>({});

    const imageInputRef = useRef<HTMLInputElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

    const fetchPosts = async () => {
        try {
            const data = await apiFetch("/community/");
            setPosts(data.map((p: any) => ({ ...p, fetched_comments: [], is_comments_open: false })));
        } catch (err: any) {
            console.error("Failed to fetch posts:", err);
            toast("error", "Failed to load discussions", err.message);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        setMounted(true);
        fetchPosts();
    }, []);

    useEffect(() => {
        if (!selectedImage) {
            setImagePreview(null);
            return;
        }
        const objectUrl = URL.createObjectURL(selectedImage);
        setImagePreview(objectUrl);
        return () => URL.revokeObjectURL(objectUrl);
    }, [selectedImage]);

    if (!mounted) return null;

    const uploadToS3 = async (file: File, fileType: "image" | "file"): Promise<{ object_key: string; public_url: string }> => {
        const postData = await apiFetch("/community/upload-url", {
            method: "POST",
            body: JSON.stringify({
                file_name: file.name,
                content_type: file.type || "application/octet-stream",
                file_type: fileType,
            }),
        });

        setUploadProgress(20);

        const formData = new FormData();
        Object.entries(postData.fields as Record<string, string>).forEach(([key, value]) => {
            formData.append(key, value);
        });
        formData.append("file", file);

        setUploadProgress(40);

        const s3Response = await fetch(postData.url, {
            method: "POST",
            body: formData,
        });

        if (!s3Response.ok && s3Response.status !== 204) {
            const errorText = await s3Response.text().catch(() => "Unknown S3 error");
            throw new Error(`S3 upload failed (${s3Response.status}): ${errorText}`);
        }

        setUploadProgress(100);
        return { object_key: postData.object_key, public_url: postData.public_url };
    };

    const handlePost = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!postContent.trim() && !selectedImage && !selectedFile) return;

        setUploading(true);
        setUploadProgress(0);

        try {
            let imageKey: string | null = null;
            let imageName: string | null = null;
            let videoKey: string | null = null;
            let videoName: string | null = null;
            let fileKey: string | null = null;
            let fileName: string | null = null;

            if (selectedImage) {
                if (selectedImage.type.startsWith("video/")) {
                    const result = await uploadToS3(selectedImage, "file");
                    videoKey = result.object_key;
                    videoName = selectedImage.name;
                } else {
                    const result = await uploadToS3(selectedImage, "image");
                    imageKey = result.object_key;
                    imageName = selectedImage.name;
                }
            }

            if (selectedFile) {
                const result = await uploadToS3(selectedFile, "file");
                fileKey = result.object_key;
                fileName = selectedFile.name;
            }

            const formData = new FormData();
            formData.append("content", postContent);
            formData.append("tags", JSON.stringify(["Community"]));
            if (imageKey) formData.append("image_key", imageKey);
            if (imageName) formData.append("image_name", imageName);
            if (videoKey) formData.append("video_key", videoKey);
            if (videoName) formData.append("video_name", videoName);
            if (fileKey) formData.append("file_key", fileKey);
            if (fileName) formData.append("file_name_field", fileName);

            const token = localStorage.getItem("auth_token");
            const response = await fetch(`${API_BASE}/api/v1/community/`, {
                method: "POST",
                headers: {
                    "Authorization": `Bearer ${token}`
                },
                body: formData
            });

            if (!response.ok) throw new Error("Failed to create post");

            const data = await response.json();
            setPosts([{ ...data, fetched_comments: [], is_comments_open: false }, ...posts]);
            setPostContent("");
            setSelectedImage(null);
            setSelectedFile(null);
            toast("success", "Topic Broadcasted", "Your discussion has been shared with the collective.");
        } catch (err: any) {
            toast("error", "Failed to Broadcast", err.message);
        } finally {
            setUploading(false);
            setUploadProgress(0);
        }
    };

    const handleLike = async (postId: string) => {
        try {
            const data = await apiFetch(`/community/${postId}/like`, { method: "POST" });
            setPosts(posts.map(p => p.id === postId ? {
                ...p,
                likes_count: data.likes_count,
                has_liked: data.has_liked
            } : p));
        } catch (err: any) {
            toast("error", "Action Failed", err.message);
        }
    };

    const toggleComments = async (postId: string) => {
        const post = posts.find(p => p.id === postId);
        if (!post) return;

        if (!post.is_comments_open && (!post.fetched_comments || post.fetched_comments.length === 0)) {
            try {
                const comments = await apiFetch(`/community/${postId}/comments`);
                setPosts(posts.map(p => p.id === postId ? {
                    ...p,
                    fetched_comments: comments,
                    is_comments_open: !p.is_comments_open
                } : p));
            } catch (err: any) {
                toast("error", "Failed to load comments", err.message);
            }
        } else {
            setPosts(posts.map(p => p.id === postId ? {
                ...p,
                is_comments_open: !p.is_comments_open
            } : p));
        }
    };

    const handleAddComment = async (postId: string) => {
        const text = activeCommentText[postId];
        if (!text?.trim()) return;

        try {
            const comment = await apiFetch(`/community/${postId}/comments`, {
                method: "POST",
                body: JSON.stringify({ content: text })
            });

            setPosts(posts.map(p => p.id === postId ? {
                ...p,
                comments_count: p.comments_count + 1,
                fetched_comments: [...(p.fetched_comments || []), comment]
            } : p));

            setActiveCommentText({ ...activeCommentText, [postId]: "" });
            toast("success", "Comment Added", "Your response has been posted.");
        } catch (err: any) {
            toast("error", "Failed to comment", err.message);
        }
    };

    const handleDelete = async (postId: string) => {
        if (!window.confirm("Are you sure you want to delete this broadcast?")) return;
        try {
            await apiFetch(`/community/${postId}`, { method: "DELETE" });
            setPosts(posts.filter(p => p.id !== postId));
            toast("success", "Terminated", "Broadcast has been removed from the collective.");
        } catch (err: any) {
            toast("error", "Failed to delete", err.message);
        }
    };

    const formatTimestamp = (ts: string) => {
        const date = new Date(ts);
        const now = new Date();
        const diff = Math.floor((now.getTime() - date.getTime()) / 1000);

        if (diff < 60) return "Just now";
        if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
        if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
        return date.toLocaleDateString();
    };

    const borderLine = `1px solid ${T.border}`;
    const borderStrong = `1px solid ${T.borderStrong}`;

    const filteredPosts = posts.filter(p => 
        p.content.toLowerCase().includes(searchQuery.toLowerCase()) ||
        p.author_name.toLowerCase().includes(searchQuery.toLowerCase())
    );

    return (
        <DashboardLayout>
            <ToastProvider />
            {/* DM Mono font — same as ProspectsPage */}
            <style>{`@import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&display=swap');`}</style>

            <div style={{ maxWidth: 900, margin: "0 auto", padding: "28px 24px 80px" }}>

                {/* ── Page Header ── */}
                <div style={{ borderBottom: borderLine, paddingBottom: 20, marginBottom: 32 }}>
                    <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
                        <div>
                            <p style={{ fontFamily: T.mono, fontSize: 9, color: T.gold, letterSpacing: "0.18em", textTransform: "uppercase", marginBottom: 6 }}>
                                FOUNDERHQ · COMMUNITY
                            </p>
                            <h1 style={{ fontSize: 22, fontWeight: 600, color: T.text, margin: 0, letterSpacing: "-0.02em" }}>
                                Community Collective
                            </h1>
                        </div>
                    </div>
                </div>

                {/* ── Search Bar ── */}
                <div style={{ border: borderLine, borderRadius: 14, padding: 20, marginBottom: 20 }}>
                    <div style={{ display: "flex", gap: 8 }}>
                        <div style={{ flex: 1, position: "relative" }}>
                            <Search size={13} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: T.textDim, pointerEvents: "none" }} />
                            <input 
                                type="text" 
                                value={searchQuery} 
                                onChange={e => setSearchQuery(e.target.value)}
                                placeholder="Search discussions by author or keyword…"
                                style={{
                                    width: "100%", paddingLeft: 36, paddingRight: 14, paddingTop: 9, paddingBottom: 9,
                                    background: "transparent", border: borderLine, borderRadius: 12,
                                    fontFamily: T.mono, fontSize: 11, color: T.text,
                                    outline: "none", letterSpacing: "0.02em",
                                }} 
                            />
                        </div>
                    </div>
                </div>

                {/* ── Section Label ── */}
                <div style={{ marginBottom: 12 }}>
                    <SectionLabel>Broadcast to the collective</SectionLabel>
                </div>

                {/* ── Post Creator Box ── */}
                <div style={{ border: borderLine, borderRadius: 14, backgroundColor: T.card, padding: 20, marginBottom: 32 }}>
                    <div style={{ display: "flex", gap: 16 }}>
                        <div style={{
                            width: 38, height: 38, flexShrink: 0,
                            display: "flex", alignItems: "center", justifyContent: "center",
                            border: `1px solid ${T.goldBorder}`, borderRadius: 12, background: T.goldMuted,
                            fontFamily: T.mono, fontSize: 12, fontWeight: 600,
                            color: T.gold,
                        }}>
                            {user?.name?.[0]?.toUpperCase() || 'F'}
                        </div>
                        <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 12 }}>
                            <textarea
                                value={postContent}
                                onChange={(e) => setPostContent(e.target.value)}
                                placeholder={uploading ? "Uploading media to cloud..." : "Broadcast your latest breakthrough..."}
                                disabled={uploading}
                                style={{
                                    width: "100%", padding: "10px 12px", background: "transparent", border: borderLine, borderRadius: 12,
                                    fontFamily: T.mono, fontSize: 11, color: T.text, outline: "none", resize: "none", lineHeight: 1.5,
                                    minHeight: 100,
                                }}
                            />

                            {/* Image Preview & File Attachment representation */}
                            {imagePreview && (
                                <div style={{ position: "relative", display: "inline-block", width: "fit-content", border: borderLine, borderRadius: 8, padding: 4 }}>
                                    {selectedImage && selectedImage.type.startsWith("video/") ? (
                                        <video src={imagePreview} style={{ maxHeight: 160, display: "block" }} controls muted />
                                    ) : (
                                        <img src={imagePreview} alt="Preview" style={{ maxHeight: 160, display: "block" }} />
                                    )}
                                    <button onClick={() => setSelectedImage(null)}
                                        style={{
                                            position: "absolute", top: -8, right: -8, width: 20, height: 20,
                                            background: "#EF4444", color: "#FFF", border: "none", cursor: "pointer",
                                            display: "flex", alignItems: "center", justifyContent: "center", fontSize: 10
                                        }}>
                                        <X size={10} />
                                    </button>
                                </div>
                            )}

                            {selectedFile && (
                                <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 12px", border: borderLine, borderRadius: 12, background: T.goldMuted, width: "fit-content" }}>
                                    <Paperclip size={12} style={{ color: T.gold }} />
                                    <span style={{ fontFamily: T.mono, fontSize: 10, color: T.textMuted }}>{selectedFile.name}</span>
                                    <button onClick={() => setSelectedFile(null)}
                                        style={{
                                            background: "transparent", border: "none", color: "#EF4444", cursor: "pointer",
                                            display: "flex", alignItems: "center", justifyContent: "center"
                                        }}>
                                        <X size={12} />
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Action Bar */}
                    <div style={{ borderTop: borderLine, marginTop: 16, paddingTop: 16, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
                        <div style={{ display: "flex", gap: 8 }}>
                            <input type="file" accept="image/*,video/*" style={{ display: "none" }} ref={imageInputRef} onChange={(e) => { const file = e.target.files?.[0]; if (file) setSelectedImage(file); }} />
                            <input type="file" style={{ display: "none" }} ref={fileInputRef} onChange={(e) => { const file = e.target.files?.[0]; if (file) setSelectedFile(file); }} />

                            <button onClick={() => imageInputRef.current?.click()}
                                style={{
                                    display: "flex", alignItems: "center", gap: 6,
                                    padding: "6px 14px", background: "transparent",
                                    border: borderLine, borderRadius: 12, color: T.textMuted,
                                    fontFamily: T.mono, fontSize: 9, fontWeight: 600,
                                    letterSpacing: "0.1em", textTransform: "uppercase",
                                    cursor: "pointer", transition: "all 0.15s",
                                }}
                                onMouseEnter={e => { e.currentTarget.style.borderColor = T.gold; e.currentTarget.style.color = T.gold; }}
                                onMouseLeave={e => { e.currentTarget.style.borderColor = T.border; e.currentTarget.style.color = T.textMuted; }}
                            >
                                <ImageIcon size={11} />
                                Visual Asset
                            </button>

                            <button onClick={() => fileInputRef.current?.click()}
                                style={{
                                    display: "flex", alignItems: "center", gap: 6,
                                    padding: "6px 14px", background: "transparent",
                                    border: borderLine, borderRadius: 12, color: T.textMuted,
                                    fontFamily: T.mono, fontSize: 9, fontWeight: 600,
                                    letterSpacing: "0.1em", textTransform: "uppercase",
                                    cursor: "pointer", transition: "all 0.15s",
                                }}
                                onMouseEnter={e => { e.currentTarget.style.borderColor = T.gold; e.currentTarget.style.color = T.gold; }}
                                onMouseLeave={e => { e.currentTarget.style.borderColor = T.border; e.currentTarget.style.color = T.textMuted; }}
                            >
                                <Paperclip size={11} />
                                Data Sheet
                            </button>
                        </div>

                        <button onClick={handlePost}
                            disabled={uploading || (!postContent.trim() && !selectedImage && !selectedFile)}
                            style={{
                                display: "flex", alignItems: "center", gap: 6,
                                padding: "7px 18px", background: T.gold,
                                border: `1px solid ${T.gold}`, borderRadius: 12, color: "var(--accent-contrast, #FFFFFF)",
                                fontFamily: T.mono, fontSize: 9, fontWeight: 600,
                                letterSpacing: "0.12em", textTransform: "uppercase",
                                cursor: (uploading || (!postContent.trim() && !selectedImage && !selectedFile)) ? "not-allowed" : "pointer",
                                opacity: (uploading || (!postContent.trim() && !selectedImage && !selectedFile)) ? 0.35 : 1, transition: "all 0.15s",
                            }}
                            onMouseEnter={e => { if (!uploading) { (e.currentTarget as HTMLButtonElement).style.background = T.goldMuted; (e.currentTarget as HTMLButtonElement).style.color = T.gold; } }}
                            onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = T.gold; (e.currentTarget as HTMLButtonElement).style.color = "var(--accent-contrast, #FFFFFF)"; }}
                        >
                            {uploading ? `Uploading ${uploadProgress}%` : "Broadcast"}
                        </button>
                    </div>
                </div>

                {/* ── Section Label ── */}
                <div style={{ marginBottom: 12 }}>
                    <SectionLabel>Collective Broadcast Feed</SectionLabel>
                </div>

                {loading ? (
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "64px 0", border: borderLine, borderRadius: 12, gap: 14 }}>
                        <RefreshCw size={20} style={{ color: T.gold }} className="animate-spin" />
                        <span style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, letterSpacing: "0.12em", textTransform: "uppercase" }}>
                            Loading collective feed…
                        </span>
                    </div>
                ) : filteredPosts.length === 0 ? (
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "64px 0", border: borderLine, borderRadius: 12, gap: 12 }}>
                        <Users size={22} style={{ color: T.textDim }} />
                        <p style={{ fontFamily: T.mono, fontSize: 10, fontWeight: 600, color: T.textMuted, letterSpacing: "0.1em", textTransform: "uppercase", margin: 0 }}>
                            No broadcasts found
                        </p>
                        <p style={{ fontFamily: T.mono, fontSize: 9, color: T.textDim, textAlign: "center", maxWidth: 380, lineHeight: 1.7, margin: 0 }}>
                            Adjust filters or try sharing an update/research note.
                        </p>
                    </div>
                ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                        {filteredPosts.map(post => (
                            <div key={post.id} style={{ border: borderLine, borderRadius: 14, padding: 20, backgroundColor: T.card }}>
                                {/* Post Header */}
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 16 }}>
                                    <div style={{ display: "flex", gap: 12 }}>
                                        <div style={{
                                            width: 34, height: 34, flexShrink: 0,
                                            display: "flex", alignItems: "center", justifyContent: "center",
                                            border: `1px solid ${T.borderStrong}`, borderRadius: 12, background: "var(--surface-2)",
                                            fontFamily: T.mono, fontSize: 11, fontWeight: 600,
                                            color: T.gold,
                                        }}>
                                            {post.author_name?.[0]?.toUpperCase() || 'F'}
                                        </div>
                                        <div>
                                            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                                                <span style={{ fontSize: 12, fontWeight: 600, color: T.text }}>
                                                    {post.author_name}
                                                </span>
                                                <span style={{
                                                    display: "inline-flex", alignItems: "center",
                                                    padding: "2px 8px", border: `1px solid color-mix(in srgb, ${post.author_role === 'founder' ? T.gold : post.author_role === 'investor' ? T.up : "#5B8FE8"} 19%, transparent)`, borderRadius: 8,
                                                    background: post.author_role === 'founder' ? T.goldMuted : post.author_role === 'investor' ? T.upBg : "rgba(91,143,232,0.08)",
                                                    color: post.author_role === 'founder' ? T.gold : post.author_role === 'investor' ? T.up : "#5B8FE8",
                                                    fontFamily: T.mono, fontSize: 8, fontWeight: 600, letterSpacing: "0.08em",
                                                    textTransform: "uppercase",
                                                }}>
                                                    {post.author_role}
                                                </span>
                                            </div>
                                            <p style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim, margin: "2px 0 0", textTransform: "uppercase", letterSpacing: "0.06em" }}>
                                                {formatTimestamp(post.timestamp)} · Vetted Node
                                            </p>
                                        </div>
                                    </div>

                                    {user?.user_id === post.author_id && (
                                        <button onClick={() => handleDelete(post.id)}
                                            style={{
                                                padding: 6, background: "transparent", border: "none", color: "#EF4444", cursor: "pointer",
                                                display: "flex", alignItems: "center", justifyContent: "center"
                                            }}
                                            title="Delete broadcast"
                                        >
                                            <Trash2 size={12} />
                                        </button>
                                    )}
                                </div>

                                {/* Post content */}
                                <p style={{ fontSize: 12, color: T.textMuted, lineHeight: 1.6, margin: "0 0 16px", whiteSpace: "pre-wrap" }}>
                                    {post.content}
                                </p>

                                {/* Post attachments */}
                                {post.has_image && post.image_url && (
                                    <div style={{ border: borderLine, borderRadius: 8, padding: 4, marginBottom: 16, maxWidth: 480 }}>
                                        <img
                                            src={post.image_url.startsWith('http') ? post.image_url : `${API_BASE}${post.image_url}`}
                                            alt={post.image_alt || "Visual Asset"}
                                            style={{ width: "100%", height: "auto", display: "block" }}
                                        />
                                    </div>
                                )}

                                {post.has_video && post.video_url && (
                                    <div style={{ border: borderLine, borderRadius: 8, padding: 4, marginBottom: 16, maxWidth: 480 }}>
                                        <video
                                            src={post.video_url.startsWith('http') ? post.video_url : `${API_BASE}${post.video_url}`}
                                            controls
                                            style={{ width: "100%", height: "auto", display: "block" }}
                                        />
                                    </div>
                                )}

                                {post.has_file && post.file_url && (
                                    <a
                                        href={post.file_url.startsWith('http') ? post.file_url : `${API_BASE}${post.file_url}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        style={{
                                            display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12,
                                            padding: "10px 14px", border: borderLine, borderRadius: 12, background: "transparent",
                                            textDecoration: "none", marginBottom: 16
                                        }}
                                        onMouseEnter={e => { e.currentTarget.style.borderColor = T.gold; }}
                                        onMouseLeave={e => { e.currentTarget.style.borderColor = T.border; }}
                                    >
                                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                            <FileText size={14} style={{ color: T.gold }} />
                                            <span style={{ fontFamily: T.mono, fontSize: 10, color: T.text }}>{post.file_name || "Data Sheet"}</span>
                                        </div>
                                        <Download size={12} style={{ color: T.textMuted }} />
                                    </a>
                                )}

                                {/* Action Buttons (Like / Comment) */}
                                <div style={{ borderTop: borderLine, paddingTop: 12, display: "flex", gap: 8 }}>
                                    <button
                                        onClick={() => handleLike(post.id)}
                                        style={{
                                            display: "flex", alignItems: "center", gap: 6,
                                            padding: "5px 12px", background: "transparent",
                                            border: borderLine, borderRadius: 8, color: post.has_liked ? "#E05252" : T.textMuted,
                                            fontFamily: T.mono, fontSize: 9, fontWeight: 500,
                                            cursor: "pointer", transition: "all 0.15s",
                                        }}
                                        onMouseEnter={e => { e.currentTarget.style.borderColor = T.gold; }}
                                        onMouseLeave={e => { e.currentTarget.style.borderColor = T.border; }}
                                    >
                                        <Heart size={11} className={post.has_liked ? 'fill-rose-500' : ''} style={{ color: post.has_liked ? '#E05252' : undefined }} />
                                        <span>{post.likes_count}</span>
                                    </button>

                                    <button
                                        onClick={() => toggleComments(post.id)}
                                        style={{
                                            display: "flex", alignItems: "center", gap: 6,
                                            padding: "5px 12px", background: "transparent",
                                            border: borderLine, borderRadius: 8, color: post.is_comments_open ? T.gold : T.textMuted,
                                            fontFamily: T.mono, fontSize: 9, fontWeight: 500,
                                            cursor: "pointer", transition: "all 0.15s",
                                        }}
                                        onMouseEnter={e => { e.currentTarget.style.borderColor = T.gold; }}
                                        onMouseLeave={e => { e.currentTarget.style.borderColor = T.border; }}
                                    >
                                        <MessageSquare size={11} />
                                        <span>{post.comments_count}</span>
                                    </button>
                                </div>

                                {/* Threaded Comments list */}
                                {post.is_comments_open && (
                                    <div style={{ borderTop: borderLine, marginTop: 12, paddingTop: 12, display: "flex", flexDirection: "column", gap: 10 }}>
                                        {post.fetched_comments?.map(comment => (
                                            <div key={comment.id} style={{ display: "flex", gap: 10, paddingLeft: 12, borderLeft: `2px solid ${T.borderStrong}` }}>
                                                <div style={{
                                                    width: 24, height: 24, flexShrink: 0,
                                                    display: "flex", alignItems: "center", justifyContent: "center",
                                                    border: `1px solid ${T.borderStrong}`, borderRadius: 12, background: "var(--surface-1)",
                                                    fontFamily: T.mono, fontSize: 9, fontWeight: 500, color: T.textMuted
                                                }}>
                                                    {comment.author_name?.[0]?.toUpperCase() || 'C'}
                                                </div>
                                                <div>
                                                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                                                        <span style={{ fontSize: 10, fontWeight: 600, color: T.text }}>{comment.author_name}</span>
                                                        <span style={{ fontFamily: T.mono, fontSize: 8, color: T.textDim }}>{formatTimestamp(comment.timestamp)}</span>
                                                    </div>
                                                    <p style={{ fontSize: 11, color: T.textMuted, margin: "2px 0 0", lineHeight: 1.4 }}>
                                                        {comment.content}
                                                    </p>
                                                </div>
                                            </div>
                                        ))}

                                        {/* Comment Input */}
                                        <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
                                            <input
                                                type="text"
                                                value={activeCommentText[post.id] || ""}
                                                onChange={(e) => setActiveCommentText({ ...activeCommentText, [post.id]: e.target.value })}
                                                onKeyDown={(e) => e.key === 'Enter' && handleAddComment(post.id)}
                                                placeholder="Contribute to the dialogue..."
                                                style={{
                                                    flex: 1, padding: "8px 12px", background: "transparent", border: borderLine, borderRadius: 12,
                                                    fontFamily: T.mono, fontSize: 10, color: T.text, outline: "none"
                                                }}
                                            />
                                            <button
                                                onClick={() => handleAddComment(post.id)}
                                                disabled={!(activeCommentText[post.id]?.trim())}
                                                style={{
                                                    padding: "8px 14px", background: "transparent", border: `1px solid ${T.goldBorder}`, borderRadius: 12,
                                                    color: T.gold, fontFamily: T.mono, fontSize: 9, fontWeight: 600,
                                                    cursor: (activeCommentText[post.id]?.trim()) ? "pointer" : "not-allowed",
                                                    opacity: (activeCommentText[post.id]?.trim()) ? 1 : 0.35
                                                }}
                                            >
                                                Reply
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </DashboardLayout>
    );
}

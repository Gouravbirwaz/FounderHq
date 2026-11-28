"use client";
import React, { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
    Bell, CheckCheck, Sparkles, FileCheck, Flame, ShieldCheck,
    PhoneCall, Coins, Trash2, ArrowRight, Zap, RefreshCw, X
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { toast } from "@/components/ui/Toast";

export interface NotificationItem {
    id: string;
    title: string;
    content: string;
    type: string;
    link?: string;
    read: boolean;
    created_at: string;
    time_ago?: string;
}

export function NotificationBell() {
    const router = useRouter();
    const dropdownRef = useRef<HTMLDivElement>(null);

    const [notifications, setNotifications] = useState<NotificationItem[]>([]);
    const [unreadCount, setUnreadCount] = useState<number>(0);
    const [isOpen, setIsOpen] = useState<boolean>(false);
    const [filter, setFilter] = useState<"all" | "unread">("all");
    const [loading, setLoading] = useState<boolean>(false);
    const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
    const previousUnreadRef = useRef<number>(0);

    const loadNotifications = async (quiet: boolean = false) => {
        if (!quiet) setLoading(true);
        else setIsRefreshing(true);

        try {
            const data = await apiFetch("/notifications", { bypassCache: true });
            let items: NotificationItem[] = [];
            let unread = 0;

            if (Array.isArray(data)) {
                items = data;
                unread = items.filter(n => !n.read).length;
            } else if (data && typeof data === "object") {
                items = data.notifications || [];
                unread = typeof data.unread_count === "number" ? data.unread_count : items.filter(n => !n.read).length;
            }

            // Check if brand new unread notification arrived while user is active
            if (quiet && unread > previousUnreadRef.current && items.length > 0) {
                const newest = items.find(n => !n.read);
                if (newest) {
                    toast("info", newest.title, newest.content.slice(0, 90) + (newest.content.length > 90 ? "..." : ""));
                }
            }

            previousUnreadRef.current = unread;
            setNotifications(items);
            setUnreadCount(unread);
        } catch (err) {
            console.warn("Notifications fetch error:", err);
            // Fallback: If network is temporarily unavailable, keep existing or provide default
        } finally {
            setLoading(false);
            setIsRefreshing(false);
        }
    };

    useEffect(() => {
        loadNotifications();

        // Background interval check every 15 seconds
        const interval = setInterval(() => {
            loadNotifications(true);
        }, 15000);

        // Check on window focus
        const onFocus = () => loadNotifications(true);
        window.addEventListener("focus", onFocus);

        return () => {
            clearInterval(interval);
            window.removeEventListener("focus", onFocus);
        };
    }, []);

    // Close dropdown on outside click
    useEffect(() => {
        const handleClickOutside = (e: MouseEvent) => {
            if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
                setIsOpen(false);
            }
        };
        if (isOpen) {
            document.addEventListener("mousedown", handleClickOutside);
        }
        return () => {
            document.removeEventListener("mousedown", handleClickOutside);
        };
    }, [isOpen]);

    const handleMarkAsRead = async (item: NotificationItem, e?: React.MouseEvent) => {
        if (e) e.stopPropagation();
        
        // Optimistic update
        setNotifications(prev => prev.map(n => n.id === item.id ? { ...n, read: true } : n));
        setUnreadCount(prev => Math.max(0, prev - (item.read ? 0 : 1)));

        try {
            await apiFetch(`/notifications/${item.id}/read`, { method: "POST" });
        } catch (err) {
            console.warn("Failed to mark notification read on backend:", err);
        }

        if (item.link) {
            setIsOpen(false);
            router.push(item.link);
        }
    };

    const handleMarkAllRead = async () => {
        setNotifications(prev => prev.map(n => ({ ...n, read: true })));
        setUnreadCount(0);
        try {
            await apiFetch("/notifications/mark-all-read", { method: "POST" });
            toast("success", "Notifications Cleared", "All alerts marked as acknowledged.");
        } catch (err) {
            console.warn("Failed to mark all read:", err);
        }
    };

    const handleDelete = async (id: string, e: React.MouseEvent) => {
        e.stopPropagation();
        const target = notifications.find(n => n.id === id);
        setNotifications(prev => prev.filter(n => n.id !== id));
        if (target && !target.read) {
            setUnreadCount(prev => Math.max(0, prev - 1));
        }
        try {
            await apiFetch(`/notifications/${id}`, { method: "DELETE" });
        } catch (err) {
            console.warn("Failed to delete notification:", err);
        }
    };

    const handleTriggerTest = async () => {
        try {
            const res = await apiFetch("/notifications/test", { method: "POST" });
            if (res && res.notification) {
                setNotifications(prev => [res.notification, ...prev]);
                setUnreadCount(prev => prev + 1);
                toast("success", "Test Alert Delivered", "In-app and email dispatch circuits confirmed active.");
            }
        } catch (err) {
            toast("error", "Test Trigger Failed", "Could not fire test alert.");
        }
    };

    const filteredList = notifications.filter(n => filter === "all" || !n.read);

    const getTypeMeta = (type: string) => {
        switch (type) {
            case "safe":
                return {
                    icon: FileCheck,
                    color: "#10b981",
                    bg: "rgba(16, 185, 129, 0.12)",
                    border: "rgba(16, 185, 129, 0.25)",
                    label: "SAFE NOTE"
                };
            case "update":
                return {
                    icon: Flame,
                    color: "#f97316",
                    bg: "rgba(249, 115, 22, 0.12)",
                    border: "rgba(249, 115, 22, 0.25)",
                    label: "UPDATE"
                };
            case "vault":
                return {
                    icon: ShieldCheck,
                    color: "#06b6d4",
                    bg: "rgba(6, 182, 212, 0.12)",
                    border: "rgba(6, 182, 212, 0.25)",
                    label: "DOCSEND"
                };
            case "deal_memo":
                return {
                    icon: Sparkles,
                    color: "#f5c563",
                    bg: "rgba(245, 197, 99, 0.15)",
                    border: "rgba(245, 197, 99, 0.3)",
                    label: "DEAL MEMO"
                };
            case "huddle":
                return {
                    icon: PhoneCall,
                    color: "#a855f7",
                    bg: "rgba(168, 85, 247, 0.12)",
                    border: "rgba(168, 85, 247, 0.25)",
                    label: "HUDDLE"
                };
            case "fundraise":
                return {
                    icon: Coins,
                    color: "#eab308",
                    bg: "rgba(234, 179, 8, 0.12)",
                    border: "rgba(234, 179, 8, 0.25)",
                    label: "FUNDRAISE"
                };
            default:
                return {
                    icon: Bell,
                    color: "#f5c563",
                    bg: "rgba(245, 197, 99, 0.1)",
                    border: "rgba(245, 197, 99, 0.2)",
                    label: "ALERT"
                };
        }
    };

    return (
        <div style={{ position: "relative" }} ref={dropdownRef}>
            {/* Bell Trigger Button */}
            <motion.button
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                onClick={() => setIsOpen(!isOpen)}
                aria-label="Notifications"
                style={{
                    position: "relative",
                    width: 38,
                    height: 38,
                    borderRadius: 10,
                    background: isOpen ? "rgba(245, 197, 99, 0.12)" : "var(--surface-1, rgba(255,255,255,0.04))",
                    border: isOpen ? "1px solid rgba(245, 197, 99, 0.4)" : "1px solid var(--border-subtle, rgba(255,255,255,0.08))",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: "pointer",
                    color: isOpen || unreadCount > 0 ? "#f5c563" : "var(--text-secondary, #94a3b8)",
                    transition: "all 0.2s ease"
                }}
            >
                <Bell size={18} />

                {/* Unread Glowing Badge */}
                {unreadCount > 0 && (
                    <motion.span
                        initial={{ scale: 0 }}
                        animate={{ scale: 1 }}
                        style={{
                            position: "absolute",
                            top: -4,
                            right: -4,
                            background: "linear-gradient(135deg, #f5c563 0%, #d97706 100%)",
                            color: "#0a0a0c",
                            fontSize: 10,
                            fontWeight: 800,
                            fontFamily: "var(--font-mono, monospace)",
                            padding: "1px 5px",
                            borderRadius: 10,
                            minWidth: 16,
                            height: 16,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            boxShadow: "0 0 10px rgba(245, 197, 99, 0.6)",
                            border: "1px solid #ffffff",
                            lineHeight: 1
                        }}
                    >
                        {unreadCount > 9 ? "9+" : unreadCount}
                    </motion.span>
                )}
            </motion.button>

            {/* Dropdown Panel */}
            <AnimatePresence>
                {isOpen && (
                    <motion.div
                        initial={{ opacity: 0, y: 10, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 8, scale: 0.96 }}
                        transition={{ duration: 0.18, ease: "easeOut" }}
                        style={{
                            position: "absolute",
                            top: "calc(100% + 10px)",
                            right: 0,
                            width: 390,
                            maxWidth: "92vw",
                            background: "rgba(12, 13, 16, 0.96)",
                            backdropFilter: "blur(24px) saturate(180%)",
                            WebkitBackdropFilter: "blur(24px) saturate(180%)",
                            border: "1px solid rgba(245, 197, 99, 0.2)",
                            borderRadius: 14,
                            boxShadow: "0 24px 60px -12px rgba(0,0,0,0.85), 0 0 24px rgba(245, 197, 99, 0.08)",
                            zIndex: 100,
                            overflow: "hidden",
                            display: "flex",
                            flexDirection: "column"
                        }}
                    >
                        {/* Header */}
                        <div style={{
                            padding: "14px 18px",
                            borderBottom: "1px solid rgba(255, 255, 255, 0.07)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            background: "linear-gradient(180deg, rgba(255,255,255,0.03) 0%, transparent 100%)"
                        }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                <div style={{
                                    width: 7,
                                    height: 7,
                                    borderRadius: "50%",
                                    background: unreadCount > 0 ? "#10b981" : "#64748b",
                                    boxShadow: unreadCount > 0 ? "0 0 8px #10b981" : "none"
                                }} />
                                <span style={{
                                    fontFamily: "var(--font-mono, monospace)",
                                    fontSize: 11,
                                    fontWeight: 700,
                                    letterSpacing: "0.08em",
                                    color: "#f5c563",
                                    textTransform: "uppercase"
                                }}>
                                    Activity Stream
                                </span>
                                {unreadCount > 0 && (
                                    <span style={{
                                        fontFamily: "var(--font-mono, monospace)",
                                        fontSize: 10,
                                        padding: "2px 6px",
                                        borderRadius: 4,
                                        background: "rgba(245, 197, 99, 0.15)",
                                        color: "#f5c563",
                                        border: "1px solid rgba(245, 197, 99, 0.3)",
                                        fontWeight: 700
                                    }}>
                                        {unreadCount} NEW
                                    </span>
                                )}
                            </div>

                            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                <button
                                    onClick={() => loadNotifications(true)}
                                    title="Refresh Notifications"
                                    style={{
                                        background: "transparent",
                                        border: "none",
                                        color: isRefreshing ? "#f5c563" : "#64748b",
                                        cursor: "pointer",
                                        padding: 4,
                                        borderRadius: 6,
                                        display: "flex",
                                        alignItems: "center"
                                    }}
                                >
                                    <RefreshCw size={13} className={isRefreshing ? "animate-spin" : ""} />
                                </button>
                                {unreadCount > 0 && (
                                    <button
                                        onClick={handleMarkAllRead}
                                        title="Mark all as read"
                                        style={{
                                            background: "rgba(255,255,255,0.05)",
                                            border: "1px solid rgba(255,255,255,0.08)",
                                            color: "#94a3b8",
                                            fontSize: 11,
                                            padding: "3px 8px",
                                            borderRadius: 6,
                                            cursor: "pointer",
                                            display: "flex",
                                            alignItems: "center",
                                            gap: 4,
                                            fontFamily: "var(--font-mono, monospace)",
                                            transition: "all 0.2s"
                                        }}
                                        onMouseEnter={(e) => {
                                            e.currentTarget.style.color = "#f5c563";
                                            e.currentTarget.style.borderColor = "rgba(245, 197, 99, 0.3)";
                                        }}
                                        onMouseLeave={(e) => {
                                            e.currentTarget.style.color = "#94a3b8";
                                            e.currentTarget.style.borderColor = "rgba(255,255,255,0.08)";
                                        }}
                                    >
                                        <CheckCheck size={12} />
                                        <span>Mark Read</span>
                                    </button>
                                )}
                            </div>
                        </div>

                        {/* Filter tabs & Test Alert trigger */}
                        <div style={{
                            padding: "8px 16px",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            borderBottom: "1px solid rgba(255, 255, 255, 0.05)",
                            background: "rgba(0,0,0,0.2)"
                        }}>
                            <div style={{ display: "flex", gap: 6 }}>
                                <button
                                    onClick={() => setFilter("all")}
                                    style={{
                                        background: filter === "all" ? "rgba(245, 197, 99, 0.15)" : "transparent",
                                        color: filter === "all" ? "#f5c563" : "#64748b",
                                        border: filter === "all" ? "1px solid rgba(245, 197, 99, 0.3)" : "1px solid transparent",
                                        padding: "3px 10px",
                                        borderRadius: 6,
                                        fontSize: 11,
                                        fontFamily: "var(--font-mono, monospace)",
                                        fontWeight: 600,
                                        cursor: "pointer"
                                    }}
                                >
                                    All ({notifications.length})
                                </button>
                                <button
                                    onClick={() => setFilter("unread")}
                                    style={{
                                        background: filter === "unread" ? "rgba(245, 197, 99, 0.15)" : "transparent",
                                        color: filter === "unread" ? "#f5c563" : "#64748b",
                                        border: filter === "unread" ? "1px solid rgba(245, 197, 99, 0.3)" : "1px solid transparent",
                                        padding: "3px 10px",
                                        borderRadius: 6,
                                        fontSize: 11,
                                        fontFamily: "var(--font-mono, monospace)",
                                        fontWeight: 600,
                                        cursor: "pointer"
                                    }}
                                >
                                    Unread ({unreadCount})
                                </button>
                            </div>

                            <button
                                onClick={handleTriggerTest}
                                title="Dispatch test alert across in-app & email engine"
                                style={{
                                    background: "transparent",
                                    border: "1px dashed rgba(245, 197, 99, 0.3)",
                                    color: "#f5c563",
                                    fontSize: 10,
                                    fontFamily: "var(--font-mono, monospace)",
                                    padding: "2px 8px",
                                    borderRadius: 5,
                                    cursor: "pointer",
                                    display: "flex",
                                    alignItems: "center",
                                    gap: 3,
                                    opacity: 0.8
                                }}
                                onMouseEnter={(e) => { e.currentTarget.style.opacity = "1"; }}
                                onMouseLeave={(e) => { e.currentTarget.style.opacity = "0.8"; }}
                            >
                                <Zap size={10} />
                                <span>Simulate</span>
                            </button>
                        </div>

                        {/* Notifications List */}
                        <div style={{
                            maxHeight: 380,
                            overflowY: "auto",
                            padding: "6px 8px",
                            display: "flex",
                            flexDirection: "column",
                            gap: 4
                        }}>
                            {loading && notifications.length === 0 ? (
                                <div style={{ padding: "40px 20px", textAlign: "center", color: "#64748b", fontSize: 13 }}>
                                    <RefreshCw size={18} className="animate-spin" style={{ margin: "0 auto 8px auto", opacity: 0.6 }} />
                                    <span>Syncing notification ledger...</span>
                                </div>
                            ) : filteredList.length === 0 ? (
                                <div style={{ padding: "44px 20px", textAlign: "center" }}>
                                    <div style={{
                                        width: 44,
                                        height: 44,
                                        borderRadius: "50%",
                                        background: "rgba(255,255,255,0.03)",
                                        border: "1px solid rgba(255,255,255,0.06)",
                                        display: "flex",
                                        alignItems: "center",
                                        justifyContent: "center",
                                        margin: "0 auto 12px auto",
                                        color: "#64748b"
                                    }}>
                                        <Bell size={20} />
                                    </div>
                                    <div style={{ color: "#e2e8f0", fontSize: 13, fontWeight: 600, marginBottom: 4 }}>
                                        {filter === "unread" ? "No unread notifications" : "No activity recorded yet"}
                                    </div>
                                    <div style={{ color: "#64748b", fontSize: 11, maxWidth: 220, margin: "0 auto" }}>
                                        SAFE signatures, deck visits, and monthly updates will automatically populate here.
                                    </div>
                                </div>
                            ) : (
                                filteredList.map((item) => {
                                    const meta = getTypeMeta(item.type);
                                    const IconComp = meta.icon;

                                    return (
                                        <div
                                            key={item.id}
                                            onClick={() => handleMarkAsRead(item)}
                                            style={{
                                                padding: "12px 14px",
                                                borderRadius: 10,
                                                background: item.read ? "rgba(255,255,255,0.015)" : "rgba(245, 197, 99, 0.05)",
                                                border: item.read ? "1px solid rgba(255,255,255,0.04)" : "1px solid rgba(245, 197, 99, 0.22)",
                                                cursor: "pointer",
                                                position: "relative",
                                                transition: "all 0.18s ease"
                                            }}
                                            onMouseEnter={(e) => {
                                                e.currentTarget.style.background = item.read ? "rgba(255,255,255,0.03)" : "rgba(245, 197, 99, 0.09)";
                                                e.currentTarget.style.borderColor = "rgba(245, 197, 99, 0.4)";
                                            }}
                                            onMouseLeave={(e) => {
                                                e.currentTarget.style.background = item.read ? "rgba(255,255,255,0.015)" : "rgba(245, 197, 99, 0.05)";
                                                e.currentTarget.style.borderColor = item.read ? "rgba(255,255,255,0.04)" : "rgba(245, 197, 99, 0.22)";
                                            }}
                                        >
                                            <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
                                                {/* Category Badge Icon */}
                                                <div style={{
                                                    width: 30,
                                                    height: 30,
                                                    borderRadius: 8,
                                                    background: meta.bg,
                                                    border: `1px solid ${meta.border}`,
                                                    display: "flex",
                                                    alignItems: "center",
                                                    justifyContent: "center",
                                                    color: meta.color,
                                                    flexShrink: 0,
                                                    marginTop: 1
                                                }}>
                                                    <IconComp size={15} />
                                                </div>

                                                {/* Content */}
                                                <div style={{ flex: 1, minWidth: 0 }}>
                                                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, marginBottom: 2 }}>
                                                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                                            <span style={{
                                                                fontSize: 10,
                                                                fontFamily: "var(--font-mono, monospace)",
                                                                color: meta.color,
                                                                fontWeight: 700,
                                                                letterSpacing: "0.05em"
                                                            }}>
                                                                {meta.label}
                                                            </span>
                                                            {!item.read && (
                                                                <span style={{
                                                                    width: 6,
                                                                    height: 6,
                                                                    borderRadius: "50%",
                                                                    background: "#f5c563",
                                                                    boxShadow: "0 0 6px #f5c563"
                                                                }} />
                                                            )}
                                                        </div>
                                                        <span style={{
                                                            fontSize: 10,
                                                            fontFamily: "var(--font-mono, monospace)",
                                                            color: "#64748b"
                                                        }}>
                                                            {item.time_ago || "recently"}
                                                        </span>
                                                    </div>

                                                    <div style={{
                                                        fontSize: 12.5,
                                                        fontWeight: item.read ? 500 : 700,
                                                        color: item.read ? "#e2e8f0" : "#ffffff",
                                                        lineHeight: 1.35,
                                                        marginBottom: 3
                                                    }}>
                                                        {item.title}
                                                    </div>

                                                    <div style={{
                                                        fontSize: 11.5,
                                                        color: "#94a3b8",
                                                        lineHeight: 1.45,
                                                        display: "-webkit-box",
                                                        WebkitLineClamp: 2,
                                                        WebkitBoxOrient: "vertical",
                                                        overflow: "hidden"
                                                    }}>
                                                        {item.content}
                                                    </div>

                                                    {/* Action Row */}
                                                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 8 }}>
                                                        {item.link ? (
                                                            <span style={{
                                                                display: "flex",
                                                                alignItems: "center",
                                                                gap: 3,
                                                                fontSize: 10.5,
                                                                fontFamily: "var(--font-mono, monospace)",
                                                                color: "#f5c563",
                                                                fontWeight: 600
                                                            }}>
                                                                <span>Review Event</span>
                                                                <ArrowRight size={11} />
                                                            </span>
                                                        ) : <div />}

                                                        <button
                                                            onClick={(e) => handleDelete(item.id, e)}
                                                            title="Dismiss notification"
                                                            style={{
                                                                background: "transparent",
                                                                border: "none",
                                                                color: "#475569",
                                                                cursor: "pointer",
                                                                padding: 2,
                                                                borderRadius: 4,
                                                                display: "flex",
                                                                alignItems: "center"
                                                            }}
                                                            onMouseEnter={(e) => { e.currentTarget.style.color = "#ef4444"; }}
                                                            onMouseLeave={(e) => { e.currentTarget.style.color = "#475569"; }}
                                                        >
                                                            <Trash2 size={12} />
                                                        </button>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                        </div>

                        {/* Footer Status Bar */}
                        <div style={{
                            padding: "10px 16px",
                            borderTop: "1px solid rgba(255, 255, 255, 0.06)",
                            background: "rgba(0,0,0,0.35)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between"
                        }}>
                            <span style={{
                                fontSize: 10,
                                fontFamily: "var(--font-mono, monospace)",
                                color: "#64748b"
                            }}>
                                DUAL DISPATCH: IN-APP + INSTITUTIONAL SMTP
                            </span>
                            <span style={{
                                width: 6,
                                height: 6,
                                borderRadius: "50%",
                                background: "#10b981",
                                boxShadow: "0 0 6px #10b981"
                            }} />
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}

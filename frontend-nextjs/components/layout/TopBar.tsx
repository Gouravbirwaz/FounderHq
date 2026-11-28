"use client";
import { useState } from "react";
import { Search, Command, Menu, Shield } from "lucide-react";
import { motion } from "framer-motion";
import { useAuth } from "@/hooks/useAuth";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import Link from "next/link";

export function TopBar({ onMenuClickAction }: { onMenuClickAction: () => void }) {
    const { user } = useAuth();
    const [focused, setFocused] = useState(false);

    // Pull user from localStorage for instant render
    const storedUser = typeof window !== 'undefined' ? localStorage.getItem('auth_user') : null;
    const userObj = storedUser ? JSON.parse(storedUser) : null;
    const activeUser = user || userObj;
    const userName = activeUser?.name || "Founder";
    const userRole = activeUser?.role || "founder";

    const getInitials = (name: string) => {
        if (!name) return "HQ";
        const parts = name.trim().split(/\s+/);
        if (parts.length >= 2) {
            return (parts[0][0] + parts[1][0]).toUpperCase();
        }
        return parts[0].slice(0, 2).toUpperCase();
    };

    const ROLE_COLORS: Record<string, { bg: string; text: string; border: string }> = {
        founder: { bg: "rgba(245, 197, 99, 0.12)", text: "#f5c563", border: "rgba(245, 197, 99, 0.3)" },
        investor: { bg: "rgba(6, 182, 212, 0.12)", text: "#06b6d4", border: "rgba(6, 182, 212, 0.3)" },
        student: { bg: "rgba(148, 163, 184, 0.12)", text: "#94a3b8", border: "rgba(148, 163, 184, 0.3)" },
        mentor: { bg: "rgba(16, 185, 129, 0.12)", text: "#10b981", border: "rgba(16, 185, 129, 0.3)" },
    };
    const roleStyle = ROLE_COLORS[userRole.toLowerCase()] || ROLE_COLORS.founder;

    return (
        <header style={{
            height: 60,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
            padding: "0 28px",
            background: "var(--topbar-bg, rgba(10, 11, 14, 0.85))",
            backdropFilter: "blur(28px) saturate(140%)",
            WebkitBackdropFilter: "blur(28px) saturate(140%)",
            borderBottom: "1px solid var(--border-color, rgba(255,255,255,0.06))",
            position: "relative",
            zIndex: 30,
        }}>
            {/* Left section: Hamburger (mobile) + Search bar */}
            <div style={{ display: "flex", alignItems: "center", gap: 14, flex: 1, maxWidth: 480 }}>
                {/* Mobile hamburger */}
                <motion.button
                    suppressHydrationWarning
                    whileTap={{ scale: 0.95 }}
                    onClick={onMenuClickAction}
                    className="lg:hidden"
                    style={{
                        background: "var(--border-subtle, rgba(255,255,255,0.05))",
                        border: "1px solid var(--border-subtle, rgba(255,255,255,0.08))",
                        borderRadius: 8,
                        width: 36,
                        height: 36,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        color: "var(--text-secondary, #94a3b8)",
                        cursor: "pointer"
                    }}
                >
                    <Menu size={16} />
                </motion.button>

                {/* Global Search Bar */}
                <div style={{ flex: 1, position: "relative" }}>
                    <Search
                        size={14}
                        style={{
                            position: "absolute",
                            left: 14,
                            top: "50%",
                            transform: "translateY(-50%)",
                            color: focused ? "#f5c563" : "var(--text-tertiary, #64748b)",
                            opacity: 0.8,
                            pointerEvents: "none",
                            transition: "color 0.25s"
                        }}
                    />
                    <input
                        readOnly
                        suppressHydrationWarning
                        placeholder="Search ventures, SAFE notes, pitch decks..."
                        onFocus={() => setFocused(true)}
                        onBlur={() => setFocused(false)}
                        style={{
                            width: "100%",
                            padding: "9px 76px 9px 38px",
                            borderRadius: "10px",
                            font: "inherit",
                            fontSize: "12.5px",
                            fontWeight: 500,
                            background: focused ? "rgba(255,255,255,0.04)" : "rgba(255,255,255,0.02)",
                            border: "1px solid",
                            borderColor: focused ? "rgba(245, 197, 99, 0.45)" : "var(--border-subtle, rgba(255,255,255,0.07))",
                            boxShadow: focused ? "0 0 16px rgba(245, 197, 99, 0.1)" : "none",
                            color: "var(--text-primary, #f8fafc)",
                            outline: "none",
                            transition: "all 0.25s ease",
                        }}
                    />
                    <div style={{
                        position: "absolute",
                        right: 10,
                        top: "50%",
                        transform: "translateY(-50%)",
                        display: "flex",
                        alignItems: "center",
                        gap: 3,
                        pointerEvents: "none",
                        background: "rgba(255,255,255,0.06)",
                        padding: "2px 6px",
                        borderRadius: "5px",
                        border: "1px solid rgba(255,255,255,0.08)"
                    }}>
                        <Command size={10} style={{ color: "var(--text-tertiary, #64748b)" }} />
                        <span style={{ fontSize: "10px", color: "var(--text-tertiary, #64748b)", fontWeight: 700 }}>K</span>
                    </div>
                </div>
            </div>

            {/* Right section: System Telemetry + Notification Bell + Theme Toggle + User Profile */}
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                {/* Syndicate Live Pulse Chip (Hidden on mobile) */}
                <div
                    className="hidden sm:flex"
                    style={{
                        alignItems: "center",
                        gap: 6,
                        padding: "4px 10px",
                        borderRadius: 20,
                        background: "rgba(16, 185, 129, 0.08)",
                        border: "1px solid rgba(16, 185, 129, 0.2)"
                    }}
                >
                    <span style={{
                        width: 6,
                        height: 6,
                        borderRadius: "50%",
                        background: "#10b981",
                        boxShadow: "0 0 8px #10b981"
                    }} />
                    <span style={{
                        fontFamily: "var(--font-mono, monospace)",
                        fontSize: 10,
                        fontWeight: 700,
                        letterSpacing: "0.06em",
                        color: "#10b981"
                    }}>
                        SYNDICATE ACTIVE
                    </span>
                </div>

                {/* Notification Bell Center */}
                <NotificationBell />

                {/* Theme Toggle */}
                <ThemeToggle />

                {/* User Profile Pill */}
                <Link
                    href="/profile"
                    style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 10,
                        padding: "4px 10px 4px 5px",
                        borderRadius: 30,
                        background: "var(--surface-1, rgba(255,255,255,0.03))",
                        border: "1px solid var(--border-subtle, rgba(255,255,255,0.07))",
                        textDecoration: "none",
                        transition: "all 0.2s ease"
                    }}
                >
                    {/* User Avatar */}
                    <div style={{
                        width: 28,
                        height: 28,
                        borderRadius: "50%",
                        background: "linear-gradient(135deg, #f5c563 0%, #b45309 100%)",
                        color: "#0a0a0c",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: 11,
                        fontWeight: 800,
                        fontFamily: "var(--font-mono, monospace)"
                    }}>
                        {getInitials(userName)}
                    </div>

                    {/* Name & Role (Desktop) */}
                    <div className="hidden md:flex" style={{ flexDirection: "column", alignItems: "flex-start", gap: 1 }}>
                        <span style={{
                            fontSize: 12,
                            fontWeight: 600,
                            color: "var(--text-primary, #f8fafc)",
                            lineHeight: 1.2
                        }}>
                            {userName}
                        </span>
                        <span style={{
                            fontSize: 9,
                            fontFamily: "var(--font-mono, monospace)",
                            fontWeight: 700,
                            color: roleStyle.text,
                            textTransform: "uppercase",
                            letterSpacing: "0.05em"
                        }}>
                            {userRole}
                        </span>
                    </div>
                </Link>
            </div>
        </header>
    );
}

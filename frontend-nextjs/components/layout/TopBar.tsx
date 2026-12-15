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
        founder:  { bg: "var(--accent-soft)", text: "var(--text-primary)", border: "var(--border-default)" },
        investor: { bg: "rgba(16, 185, 129, 0.12)", text: "#10B981", border: "rgba(16, 185, 129, 0.28)" },
        student:  { bg: "var(--accent-soft)", text: "var(--text-secondary)", border: "var(--border-default)" },
        mentor:   { bg: "rgba(16, 185, 129, 0.12)", text: "#10B981", border: "rgba(16, 185, 129, 0.28)" },
        vendor:   { bg: "var(--accent-soft)", text: "var(--text-primary)", border: "var(--border-default)" },
    };
    const roleStyle = ROLE_COLORS[userRole.toLowerCase()] || ROLE_COLORS.founder;

    return (
        <header style={{
            height: 60,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
            padding: "0 24px",
            background: "var(--topbar-bg, #000000)",
            borderBottom: "1px solid var(--border-color, #1e1e22)",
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
                        background: "var(--card-bg)",
                        border: "1px solid var(--border-default)",
                        borderRadius: 10,
                        width: 36,
                        height: 36,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        color: "var(--text-secondary)",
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
                            color: focused ? "var(--text-primary)" : "var(--text-tertiary)",
                            opacity: 0.85,
                            pointerEvents: "none",
                            transition: "color 0.2s"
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
                            borderRadius: "12px",
                            font: "inherit",
                            fontSize: "12.5px",
                            fontWeight: 500,
                            background: "var(--card-bg)",
                            border: "1px solid",
                            borderColor: focused ? "var(--accent-violet)" : "var(--border-default)",
                            boxShadow: "none",
                            color: "var(--text-primary)",
                            outline: "none",
                            transition: "border-color 0.2s ease",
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
                        background: "var(--surface-2)",
                        padding: "2px 6px",
                        borderRadius: "6px",
                        border: "1px solid var(--border-default)"
                    }}>
                        <Command size={10} style={{ color: "var(--text-tertiary)" }} />
                        <span style={{ fontSize: "10px", color: "var(--text-tertiary)", fontWeight: 700 }}>K</span>
                    </div>
                </div>
            </div>

            {/* Right section: Notification Bell + Theme Toggle + User Profile */}
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                {/* Notification Bell Center */}
                <NotificationBell />

                {/* Theme Toggle */}
                <ThemeToggle />

                {/* User Profile Pill */}
                <Link
                    href={userRole.toLowerCase() === "vendor" ? "/vendors/dashboard" : "/profile"}
                    style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 10,
                        padding: "4px 10px 4px 5px",
                        borderRadius: 14,
                        background: "var(--card-bg)",
                        border: "1px solid var(--border-default)",
                        textDecoration: "none",
                        transition: "border-color 0.2s ease"
                    }}
                >
                    {/* User Avatar */}
                    <div style={{
                        width: 28,
                        height: 28,
                        borderRadius: "50%",
                        background: "var(--accent-soft)",
                        border: "1px solid var(--accent-border)",
                        color: "var(--text-primary)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: 11,
                        fontWeight: 700,
                        fontFamily: "var(--font-mono, 'JetBrains Mono', monospace)"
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

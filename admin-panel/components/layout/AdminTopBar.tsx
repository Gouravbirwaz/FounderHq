"use client";
import { useState } from "react";
import { Bell, Search, Command, Menu, ShieldAlert } from "lucide-react";
import { motion } from "framer-motion";
import { useAuth } from "@/hooks/useAuth";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import Link from "next/link";
 
export function AdminTopBar({ onMenuClickAction }: { onMenuClickAction: () => void }) {
    const { user } = useAuth();
    const [focused, setFocused] = useState(false);
 
    return (
        <header style={{
            height: 60,
            display: "flex", alignItems: "center", gap: 16,
            padding: "0 28px",
            background: "var(--topbar-bg, rgba(6,7,12,0.85))",
            backdropFilter: "blur(28px) saturate(140%)",
            WebkitBackdropFilter: "blur(28px) saturate(140%)",
            borderBottom: "1px solid var(--border-color, rgba(255,255,255,0.06))",
            position: "relative", zIndex: 30,
        }}>
            {/* Mobile hamburger */}
            <motion.button
                suppressHydrationWarning
                whileTap={{ scale: 0.95 }}
                onClick={onMenuClickAction}
                className="lg:hidden"
                style={{ background: "var(--border-subtle)", border: "1px solid var(--border-subtle)", borderRadius: 8, width: 36, height: 36, display: "flex", alignItems: "center", justifyContent: "center", color: "var(--text-secondary)", cursor: "pointer" }}
            >
                <Menu size={16} />
            </motion.button>
 
            {/* Search bar */}
            <div style={{ flex: 1, maxWidth: 440, position: "relative" }}>
                <Search size={14} style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)", color: focused ? "#f5c563" : "var(--text-tertiary)", opacity: 0.7, pointerEvents: "none", transition: "color 0.25s" }} />
                <input
                    readOnly
                    suppressHydrationWarning
                    placeholder="Search applications, logs, configurations..."
                    onFocus={() => setFocused(true)}
                    onBlur={() => setFocused(false)}
                    style={{
                        width: "100%",
                        padding: "10px 80px 10px 40px",
                        borderRadius: "10px",
                        font: "inherit",
                        fontSize: "13px",
                        fontWeight: 500,
                        background: focused ? "var(--border-subtle)" : "transparent",
                        border: "1px solid",
                        borderColor: focused ? "rgba(245,197,99,0.5)" : "var(--border-subtle)",
                        boxShadow: focused ? "0 0 16px rgba(245,197,99,0.08)" : "none",
                        color: "var(--text-primary)",
                        outline: "none",
                        transition: "all 0.25s ease",
                        caretColor: "#f5c563",
                    }}
                />
                <div style={{ position: "absolute", right: 12, top: "50%", transform: "translateY(-50%)", display: "flex", alignItems: "center", gap: 3, pointerEvents: "none", background: "var(--border-subtle)", padding: "3px 7px", borderRadius: "6px", border: "1px solid var(--border-subtle)" }}>
                    <Command size={10} style={{ color: "var(--text-tertiary)" }} />
                    <span style={{ fontSize: "10px", color: "var(--text-tertiary)", fontWeight: 700 }}>K</span>
                </div>
            </div>
  
            <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 10 }}>
                {/* Theme Toggle */}
                <ThemeToggle />
 
                {/* Bell */}
                <motion.button
                    suppressHydrationWarning
                    whileHover={{ scale: 1.05 }}
                    whileTap={{ scale: 0.95 }}
                    style={{
                        width: 38, height: 38, borderRadius: 10,
                        display: "flex", alignItems: "center", justifyContent: "center",
                        background: "transparent",
                        border: "1px solid var(--border-subtle)",
                        color: "var(--text-secondary)",
                        cursor: "pointer", position: "relative",
                        transition: "all 0.2s ease",
                    }}
                    onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.color = "var(--text-primary)"; (e.currentTarget as HTMLButtonElement).style.borderColor = "var(--text-tertiary)"; }}
                    onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.color = "var(--text-secondary)"; (e.currentTarget as HTMLButtonElement).style.borderColor = "var(--border-subtle)"; }}
                >
                    <Bell size={15} />
                    <span style={{ position: "absolute", top: 10, right: 10, width: 5, height: 5, borderRadius: "50%", background: "#f5c563", boxShadow: "0 0 6px #f5c563" }} />
                </motion.button>
 
                {/* Divider */}
                <div style={{ width: 1, height: 24, background: "var(--border-subtle)", margin: "0 2px" }} />
 
                {/* User pill */}
                <Link href="/platform-settings" style={{ textDecoration: "none" }}>
                    <motion.div
                        whileHover={{ scale: 1.01 }}
                        style={{
                            display: "flex", alignItems: "center", gap: 10,
                            padding: "5px 14px 5px 6px",
                            borderRadius: 10,
                            background: "transparent",
                            border: "1px solid var(--border-subtle)",
                            cursor: "pointer",
                            transition: "all 0.2s ease",
                        }}
                        onMouseEnter={e => { (e.currentTarget as HTMLDivElement).style.borderColor = "var(--text-tertiary)"; }}
                        onMouseLeave={e => { (e.currentTarget as HTMLDivElement).style.borderColor = "var(--border-subtle)"; }}
                    >
                        <div style={{
                            width: 28, height: 28, borderRadius: 6, flexShrink: 0,
                            background: "linear-gradient(135deg, #f5c563 0%, #8b6e2f 100%)",
                            display: "flex", alignItems: "center", justifyContent: "center",
                            fontSize: 12, fontWeight: 700, color: "#0f1012",
                        }}>
                            {user?.name?.[0]?.toUpperCase() ?? "A"}
                        </div>
                        <div className="hidden sm:block">
                            <p style={{ fontSize: 13, fontWeight: 650, color: "var(--text-primary)", lineHeight: 1 }}>{user?.name ?? "Administrator"}</p>
                            <p style={{ fontSize: 9, color: "#ef4444", textTransform: "uppercase", letterSpacing: "0.05em", marginTop: 2, display: "flex", alignItems: "center", gap: 3 }}>
                                <ShieldAlert size={8} /> Admin Console
                            </p>
                        </div>
                    </motion.div>
                </Link>
            </div>
        </header>
    );
}

"use client";
import { useState } from "react";
import { Bell, Search, Command, Menu } from "lucide-react";
import { motion } from "framer-motion";
import { useAuth } from "@/hooks/useAuth";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import Link from "next/link";
 
export function TopBar({ onMenuClickAction }: { onMenuClickAction: () => void }) {
    const { user } = useAuth();
    const [focused, setFocused] = useState(false);
 
    const ROLE_GRADIENTS: Record<string, string> = {
        founder: "linear-gradient(135deg, var(--accent-violet) 0%, var(--accent-cyan) 100%)",
        investor: "linear-gradient(135deg, var(--accent-cyan) 0%, var(--accent-amber) 100%)",
        student: "linear-gradient(135deg, #4a5c78 0%, #2b394a 100%)",
        mentor: "linear-gradient(135deg, var(--accent-emerald) 0%, #3a5340 100%)",
    };
    const currentGrad = user?.role ? ROLE_GRADIENTS[user.role] : ROLE_GRADIENTS.founder;
 
    return (
        <header style={{
            height: 60,
            display: "flex", alignItems: "center", gap: 16,
            padding: "0 28px",
            background: "var(--topbar-bg)",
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
                <Search size={14} style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)", color: focused ? "var(--accent-violet)" : "var(--text-tertiary)", opacity: 0.7, pointerEvents: "none", transition: "color 0.25s" }} />
                <input
                    readOnly
                    suppressHydrationWarning
                    placeholder="Search startups, POCs, metrics..."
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
                        borderColor: focused ? "rgba(212,178,122,0.5)" : "var(--border-subtle)",
                        boxShadow: focused ? "0 0 16px rgba(212,178,122,0.08)" : "none",
                        color: "var(--text-primary)",
                        outline: "none",
                        transition: "all 0.25s ease",
                        caretColor: "var(--accent-violet)",
                    }}
                />
                <div style={{ position: "absolute", right: 12, top: "50%", transform: "translateY(-50%)", display: "flex", alignItems: "center", gap: 3, pointerEvents: "none", background: "var(--border-subtle)", padding: "3px 7px", borderRadius: "6px", border: "1px solid var(--border-subtle)" }}>
                    <Command size={10} style={{ color: "var(--text-tertiary)" }} />
                    <span style={{ fontSize: "10px", color: "var(--text-tertiary)", fontWeight: 700 }}>K</span>
                </div>
            </div>

        </header>
    );
}

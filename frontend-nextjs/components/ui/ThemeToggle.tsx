"use client";

import * as React from "react";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { motion, AnimatePresence } from "framer-motion";

export function ThemeToggle({ showLabel = false }: { showLabel?: boolean }) {
    const { resolvedTheme, setTheme } = useTheme();
    const [mounted, setMounted] = React.useState(false);

    // Prevent hydration mismatch
    React.useEffect(() => {
        setMounted(true);
    }, []);

    if (!mounted) return (
        <div style={{ width: showLabel ? 118 : 38, height: 38, borderRadius: 11, background: "var(--surface-2)", border: "1px solid var(--border-default)" }} />
    );

    const isDark = resolvedTheme === "dark";
    const nextLabel = isDark ? "Switch to Executive Slate (Light)" : "Switch to Obsidian (Dark)";

    return (
        <motion.button
            type="button"
            whileHover={{ scale: 1.04 }}
            whileTap={{ scale: 0.95 }}
            onClick={() => setTheme(isDark ? "light" : "dark")}
            title={nextLabel}
            aria-label={nextLabel}
            className="group"
            style={{
                height: 36,
                width: showLabel ? "auto" : 36,
                padding: showLabel ? "0 12px" : 0,
                borderRadius: 10,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 7,
                background: "var(--surface-2)",
                border: "1px solid var(--border-default)",
                cursor: "pointer",
                position: "relative",
                transition: "all 0.2s ease",
                color: "var(--accent-violet)",
            }}
            onMouseEnter={e => {
                e.currentTarget.style.background = "var(--accent-soft)";
                e.currentTarget.style.borderColor = "var(--accent-border)";
            }}
            onMouseLeave={e => {
                e.currentTarget.style.background = "var(--surface-2)";
                e.currentTarget.style.borderColor = "var(--border-default)";
            }}
        >
            <AnimatePresence mode="wait" initial={false}>
                <motion.div
                    key={resolvedTheme}
                    initial={{ y: 12, opacity: 0, rotate: -35 }}
                    animate={{ y: 0, opacity: 1, rotate: 0 }}
                    exit={{ y: -12, opacity: 0, rotate: 35 }}
                    transition={{ duration: 0.22, ease: "easeOut" }}
                    style={{ display: "flex", alignItems: "center", justifyContent: "center" }}
                >
                    {isDark ? (
                        <Sun size={15} color="#3B82F6" />
                    ) : (
                        <Moon size={15} color="#1D4ED8" />
                    )}
                </motion.div>
            </AnimatePresence>
            {showLabel && (
                <span style={{
                    fontSize: 11,
                    fontWeight: 600,
                    color: "var(--text-primary)",
                    letterSpacing: "-0.01em",
                    whiteSpace: "nowrap",
                }}>
                    {isDark ? "Slate Light" : "Obsidian"}
                </span>
            )}
        </motion.button>
    );
}

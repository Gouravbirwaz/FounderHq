"use client";

import * as React from "react";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { motion, AnimatePresence } from "framer-motion";

export function ThemeToggle() {
    const { resolvedTheme, setTheme } = useTheme();
    const [mounted, setMounted] = React.useState(false);

    // Prevent hydration mismatch
    React.useEffect(() => {
        setMounted(true);
    }, []);

    if (!mounted) return (
        <div style={{ width: 38, height: 38, borderRadius: 11, background: "var(--border-subtle)", border: "1px solid var(--border-default)" }} />
    );

    const isDark = resolvedTheme === "dark";

    return (
        <motion.button
            whileHover={{ scale: 1.06 }}
            whileTap={{ scale: 0.94 }}
            onClick={() => setTheme(isDark ? "light" : "dark")}
            className="group"
            style={{
                width: 38, height: 38, borderRadius: 11,
                display: "flex", alignItems: "center", justifyContent: "center",
                background: "transparent",
                border: "1px solid var(--border-default)",
                cursor: "pointer",
                position: "relative",
                transition: "all 0.2s ease",
                /* Use explicit contrasting color so the icon is always visible */
                color: isDark ? "#e4e4e7" : "#27272a",
            }}
            onMouseEnter={e => {
                e.currentTarget.style.color = isDark ? "#ffffff" : "#000000";
                e.currentTarget.style.borderColor = "var(--border-hover)";
            }}
            onMouseLeave={e => {
                e.currentTarget.style.color = isDark ? "#e4e4e7" : "#27272a";
                e.currentTarget.style.borderColor = "var(--border-default)";
            }}
        >
            <AnimatePresence mode="wait" initial={false}>
                <motion.div
                    key={resolvedTheme}
                    initial={{ y: 20, opacity: 0, rotate: -45 }}
                    animate={{ y: 0, opacity: 1, rotate: 0 }}
                    exit={{ y: -20, opacity: 0, rotate: 45 }}
                    transition={{ duration: 0.3, ease: "anticipate" }}
                    style={{ display: "flex", alignItems: "center", justifyContent: "center" }}
                >
                    {isDark ? (
                        <Moon size={16} color="#e4e4e7" />
                    ) : (
                        <Sun size={16} color="#27272a" />
                    )}
                </motion.div>
            </AnimatePresence>
        </motion.button>
    );
}

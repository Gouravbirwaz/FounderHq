"use client";
import { useEffect, useRef, useState } from "react";
import { Bell, Search, Command, Menu, ArrowUpRight } from "lucide-react";
import { motion } from "framer-motion";
import { useAuth } from "@/hooks/useAuth";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api";

const QUICK_ROUTES = [
    { label: "Platform Overview", hint: "Live metrics & queues", href: "/" },
    { label: "Capital Rounds & KYB", hint: "Approve rounds, escrow wires, refunds", href: "/funding" },
    { label: "Pitch Slots & Support Arena", hint: "Review arena listings & pitch sessions", href: "/fundraise" },
    { label: "User Administration", hint: "Roles, KYC, vetting, credits", href: "/users" },
    { label: "Broadcasts & Event Alerts", hint: "Batch FCM push & email fan-out", href: "/notifications" },
    { label: "Reports & Audit Ledger", hint: "Chronological logs & CSV exports", href: "/reports" },
    { label: "Platform Settings & Probes", hint: "Fee rules & microservice health", href: "/platform-settings" },
];

export function AdminTopBar({ onMenuClickAction }: { onMenuClickAction: () => void }) {
    const { user } = useAuth();
    const router = useRouter();
    const inputRef = useRef<HTMLInputElement | null>(null);
    const [query, setQuery] = useState("");
    const [focused, setFocused] = useState(false);
    const [actionNeededCount, setActionNeededCount] = useState<number>(0);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
                e.preventDefault();
                inputRef.current?.focus();
            }
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, []);

    useEffect(() => {
        if (!user || user.role !== "admin") return;
        apiFetch("/admin/overview")
            .then((res) => {
                if (typeof res?.action_needed_count === "number") {
                    setActionNeededCount(res.action_needed_count);
                }
            })
            .catch(() => {});
    }, [user]);

    const matches = QUICK_ROUTES.filter((r) => {
        const q = query.trim().toLowerCase();
        if (!q) return true;
        return r.label.toLowerCase().includes(q) || r.hint.toLowerCase().includes(q);
    });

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

            {/* Quick Navigation Palette */}
            <div style={{ flex: 1, maxWidth: 440, position: "relative" }}>
                <Search size={14} style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)", color: focused ? "#f5c563" : "var(--text-tertiary)", opacity: 0.7, pointerEvents: "none", transition: "color 0.25s" }} />
                <input
                    ref={inputRef}
                    suppressHydrationWarning
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Jump to rounds, arena, broadcasts, users, logs..."
                    onFocus={() => setFocused(true)}
                    onBlur={() => setTimeout(() => setFocused(false), 150)}
                    onKeyDown={(e) => {
                        if (e.key === "Enter" && matches[0]) {
                            router.push(matches[0].href);
                            setQuery("");
                            inputRef.current?.blur();
                        }
                    }}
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

                {focused && (
                    <div style={{
                        position: "absolute", top: 46, left: 0, right: 0, zIndex: 60,
                        background: "#0f0f12", border: "1px solid rgba(245,197,99,0.25)",
                        borderRadius: 10, padding: 6, boxShadow: "0 18px 40px rgba(0,0,0,0.75)",
                    }}>
                        {matches.length === 0 ? (
                            <div style={{ padding: "10px 12px", fontFamily: "monospace", fontSize: 11, color: "#6e6a62" }}>
                                No matching admin routes.
                            </div>
                        ) : (
                            matches.map((item) => (
                                <button
                                    key={item.href}
                                    type="button"
                                    onMouseDown={() => {
                                        router.push(item.href);
                                        setQuery("");
                                        setFocused(false);
                                    }}
                                    style={{
                                        width: "100%", textAlign: "left", background: "transparent", border: "none",
                                        padding: "9px 12px", borderRadius: 6, cursor: "pointer",
                                        display: "flex", justifyContent: "space-between", alignItems: "center",
                                    }}
                                >
                                    <div>
                                        <div style={{ fontSize: 12, fontWeight: 700, color: "#f0ede6" }}>{item.label}</div>
                                        <div style={{ fontSize: 10, fontFamily: "monospace", color: "#a09b90" }}>{item.hint}</div>
                                    </div>
                                    <ArrowUpRight size={13} color="#f5c563" />
                                </button>
                            ))
                        )}
                    </div>
                )}
            </div>

            <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 10 }}>
                <ThemeToggle />

                <Link href="/notifications" title="Broadcasts & Dispatch Center" style={{ textDecoration: "none" }}>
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
                    >
                        <Bell size={15} />
                        {actionNeededCount > 0 && (
                            <span style={{
                                position: "absolute", top: 6, right: 6,
                                minWidth: 14, height: 14, padding: "0 3px",
                                borderRadius: 99, background: "#f5c563", color: "#08080a",
                                fontFamily: "monospace", fontSize: 9, fontWeight: 900,
                                display: "flex", alignItems: "center", justifyContent: "center",
                            }}>
                                {actionNeededCount > 9 ? "9+" : actionNeededCount}
                            </span>
                        )}
                    </motion.button>
                </Link>

                <div style={{ width: 1, height: 24, background: "var(--border-subtle)", margin: "0 2px" }} />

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
                            <p style={{ fontSize: 10, color: "#f5c563", fontFamily: "monospace", marginTop: 2 }}>{user?.role?.toUpperCase() ?? "ADMIN"}</p>
                        </div>
                    </motion.div>
                </Link>
            </div>
        </header>
    );
}

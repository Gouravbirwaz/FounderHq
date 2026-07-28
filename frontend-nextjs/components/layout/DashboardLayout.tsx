"use client";
import * as React from "react";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";
import { MarketTicker } from "@/components/market/MarketTicker";
import { useMarketData } from "@/hooks/useMarketData";
import { useTheme } from "next-themes";
import { useRouter } from "next/navigation";

export function DashboardLayout({ children }: { children: React.ReactNode }) {
    const router = useRouter();
    const [sidebarOpen, setSidebarOpen] = React.useState(false);
    const [isCollapsed, setIsCollapsed] = React.useState(false);
    const { stocks } = useMarketData();
    const { resolvedTheme } = useTheme();
    const [mounted, setMounted] = React.useState(false);
    const [isAuthenticated, setIsAuthenticated] = React.useState(false);

    React.useEffect(() => {
        setMounted(true);
        if (typeof window !== "undefined") {
            const token = localStorage.getItem("auth_token");
            if (!token) {
                router.push("/login");
                return;
            }
            setIsAuthenticated(true);
            const stored = localStorage.getItem("sidebar_collapsed");
            if (stored === "true") {
                setIsCollapsed(true);
            }
        }
    }, [router]);

    const toggleCollapse = () => {
        setIsCollapsed(prev => {
            const next = !prev;
            if (typeof window !== "undefined") {
                localStorage.setItem("sidebar_collapsed", String(next));
            }
            return next;
        });
    };

    if (!mounted || !isAuthenticated) return (
        <div className="flex h-screen bg-[var(--surface-0)] items-center justify-center">
            <div className="w-8 h-8 border-4 border-[var(--accent-violet)] border-t-transparent rounded-full animate-spin" />
        </div>
    );

    const isLight = resolvedTheme === "light";

    return (
        <div className="w-full h-screen overflow-hidden bg-[var(--surface-0)] flex font-sans relative">
            {/* Background atmosphere */}
            <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden select-none">
                {/* Subtle grid pattern */}
                <div className="absolute inset-0 opacity-[0.02] dark:opacity-[0.035]" style={{
                    backgroundImage: `radial-gradient(${isLight ? "black" : "white"} 1px, transparent 0)`,
                    backgroundSize: "28px 28px",
                }} />
                {/* Mint glow top-right */}
                <div className="absolute top-[-25%] right-[-15%] w-[65%] h-[65%] rounded-full opacity-[0.08] dark:opacity-[0.12]" style={{
                    background: "radial-gradient(circle, var(--accent-emerald) 0%, transparent 75%)",
                    filter: "blur(100px)"
                }} />
                {/* Sage/Cyan glow bottom-left */}
                <div className="absolute bottom-[-20%] left-[-15%] w-[60%] h-[60%] rounded-full opacity-[0.06] dark:opacity-[0.10]" style={{
                    background: "radial-gradient(circle, var(--accent-cyan) 0%, transparent 75%)",
                    filter: "blur(100px)"
                }} />
            </div>

            <Sidebar
                open={sidebarOpen}
                onCloseAction={() => setSidebarOpen(false)}
                isCollapsed={isCollapsed}
                onToggleCollapse={toggleCollapse}
            />

            {/* Main content */}
            <div className="flex-1 flex flex-col min-w-0 overflow-hidden relative z-1">
                <div className="flex flex-col w-full flex-shrink-0 z-30 bg-[var(--surface-0)] relative">
                    <MarketTicker stocks={stocks} />
                    <div className="lg:hidden">
                        <TopBar onMenuClickAction={() => setSidebarOpen(true)} />
                    </div>
                </div>
                <main className="flex-1 overflow-y-auto main-content-area custom-scrollbar relative z-10 bg-[var(--surface-0)]">
                    {children}
                </main>
            </div>
        </div>
    );
}

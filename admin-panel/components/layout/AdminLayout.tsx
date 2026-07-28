"use client";
import * as React from "react";
import { AdminSidebar } from "./AdminSidebar";
import { AdminTopBar } from "./AdminTopBar";
import { MarketTicker } from "@/components/market/MarketTicker";
import { useMarketData } from "@/hooks/useMarketData";
import { useTheme } from "next-themes";
import { useRouter } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { NeonButton } from "@/components/ui/NeonButton";

export function AdminLayout({ children }: { children: React.ReactNode }) {
    const router = useRouter();
    const [sidebarOpen, setSidebarOpen] = React.useState(false);
    const [isCollapsed, setIsCollapsed] = React.useState(false);
    const { stocks } = useMarketData();
    const { resolvedTheme } = useTheme();
    const [mounted, setMounted] = React.useState(false);
    const [isAuthenticated, setIsAuthenticated] = React.useState(false);
    const [isAdmin, setIsAdmin] = React.useState(true);

    React.useEffect(() => {
        setMounted(true);
        if (typeof window !== "undefined") {
            const token = localStorage.getItem("auth_token");
            if (!token) {
                router.push("/login");
                return;
            }
            const userStr = localStorage.getItem("auth_user");
            const userObj = userStr ? JSON.parse(userStr) : null;
            if (!userObj || userObj.role !== "admin") {
                setIsAdmin(false);
            } else {
                setIsAdmin(true);
            }
            setIsAuthenticated(true);
            const stored = localStorage.getItem("admin_sidebar_collapsed");
            if (stored === "true") {
                setIsCollapsed(true);
            }
        }
    }, [router]);

    const toggleCollapse = () => {
        setIsCollapsed(prev => {
            const next = !prev;
            if (typeof window !== "undefined") {
                localStorage.setItem("admin_sidebar_collapsed", String(next));
            }
            return next;
        });
    };

    const handleBackToLogin = () => {
        localStorage.removeItem("auth_token");
        localStorage.removeItem("auth_user");
        router.push("/login");
    };

    if (!mounted || !isAuthenticated) return (
        <div className="flex h-screen bg-[var(--surface-0)] items-center justify-center">
            <div className="w-8 h-8 border-4 border-[#f5c563] border-t-transparent rounded-full animate-spin" />
        </div>
    );

    if (!isAdmin) return (
        <div className="flex h-screen bg-[#08080a] items-center justify-center p-6 text-center">
            <div style={{ maxWidth: 440, background: "#0f0f12", border: "1px solid rgba(255, 255, 255, 0.08)", padding: "40px 32px", borderRadius: 16 }}>
                <ShieldAlert size={48} color="#ef4444" style={{ margin: "0 auto 20px" }} />
                <h1 style={{ fontFamily: "Outfit, sans-serif", fontSize: 24, fontWeight: 800, color: "#f0ede6", marginBottom: 12 }}>Access Denied</h1>
                <p style={{ fontFamily: "monospace", fontSize: 13, color: "#a09b90", lineHeight: 1.6, marginBottom: 28 }}>
                    Your account does not have platform administrator privileges. This console is restricted to operator roles.
                </p>
                <NeonButton onClick={handleBackToLogin} variant="danger" size="sm">
                    Log in with Admin Account
                </NeonButton>
            </div>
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
                {/* Gold glow top-right */}
                <div className="absolute top-[-25%] right-[-15%] w-[65%] h-[65%] rounded-full opacity-[0.08] dark:opacity-[0.12]" style={{
                    background: "radial-gradient(circle, #f5c563 0%, transparent 75%)",
                    filter: "blur(100px)"
                }} />
                {/* Amber glow bottom-left */}
                <div className="absolute bottom-[-20%] left-[-15%] w-[60%] h-[60%] rounded-full opacity-[0.06] dark:opacity-[0.10]" style={{
                    background: "radial-gradient(circle, #d4a84b 0%, transparent 75%)",
                    filter: "blur(100px)"
                }} />
            </div>

            <AdminSidebar
                open={sidebarOpen}
                onCloseAction={() => setSidebarOpen(false)}
                isCollapsed={isCollapsed}
                onToggleCollapse={toggleCollapse}
            />

            {/* Main content */}
            <div className="flex-1 flex flex-col min-w-0 overflow-hidden relative z-1">
                <div className="flex flex-col w-full flex-shrink-0 z-30 bg-[var(--surface-0)] relative">
                    <MarketTicker stocks={stocks} />
                    <AdminTopBar onMenuClickAction={() => setSidebarOpen(true)} />
                </div>
                <main className="flex-1 overflow-y-auto main-content-area custom-scrollbar relative z-10 bg-[var(--surface-0)]">
                    {children}
                </main>
            </div>
        </div>
    );
}

"use client";
import * as React from "react";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";
import { useTheme } from "next-themes";
import { usePathname, useRouter } from "next/navigation";
import { isVendorAllowedPath, useAuth } from "@/hooks/useAuth";

export function DashboardLayout({ children }: { children: React.ReactNode }) {
    const router = useRouter();
    const pathname = usePathname();
    const { user } = useAuth();
    const [sidebarOpen, setSidebarOpen] = React.useState(false);
    const [isCollapsed, setIsCollapsed] = React.useState(false);
    const { resolvedTheme } = useTheme();
    const [mounted, setMounted] = React.useState(false);
    const [isAuthenticated, setIsAuthenticated] = React.useState(false);
    const [isBlockedVendorRoute, setIsBlockedVendorRoute] = React.useState(false);

    React.useEffect(() => {
        setMounted(true);
        if (typeof window !== "undefined") {
            const token = localStorage.getItem("auth_token");
            if (!token) {
                router.push("/login");
                return;
            }
            let effectiveRole = user?.role;
            if (!effectiveRole) {
                try {
                    const stored = localStorage.getItem("auth_user");
                    effectiveRole = stored ? JSON.parse(stored)?.role : undefined;
                } catch {
                    // ignore
                }
            }
            if (effectiveRole === "vendor" && !isVendorAllowedPath(pathname)) {
                setIsBlockedVendorRoute(true);
                router.replace("/vendors/dashboard");
                return;
            }
            setIsBlockedVendorRoute(false);
            setIsAuthenticated(true);
            const stored = localStorage.getItem("sidebar_collapsed");
            if (stored === "true") {
                setIsCollapsed(true);
            }
        }
    }, [router, pathname, user?.role]);

    const toggleCollapse = () => {
        setIsCollapsed(prev => {
            const next = !prev;
            if (typeof window !== "undefined") {
                localStorage.setItem("sidebar_collapsed", String(next));
            }
            return next;
        });
    };

    if (!mounted || !isAuthenticated || isBlockedVendorRoute) return (
        <div className="flex h-screen bg-[var(--surface-0)] items-center justify-center">
            <div className="w-8 h-8 border-4 border-[var(--accent-violet)] border-t-transparent rounded-full animate-spin" />
        </div>
    );

    return (
        <div className="w-full h-screen overflow-hidden bg-[var(--surface-0)] flex font-sans relative">
            <Sidebar
                open={sidebarOpen}
                onCloseAction={() => setSidebarOpen(false)}
                isCollapsed={isCollapsed}
                onToggleCollapse={toggleCollapse}
            />

            {/* Main content */}
            <div className="flex-1 flex flex-col min-w-0 overflow-hidden relative z-1">
                <div className="flex flex-col w-full flex-shrink-0 z-30 bg-[var(--surface-0)] relative">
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

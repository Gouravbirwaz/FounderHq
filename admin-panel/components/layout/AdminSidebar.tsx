"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { 
    ChevronLeft, ChevronRight, LayoutDashboard, 
    User, X, Building2, Settings as SettingsIcon,
    LogOut, ClipboardList, Landmark, Send, ShieldAlert, Briefcase
} from "lucide-react";
import { useAuth } from "@/hooks/useAuth";

const NAV = [
    { label: "Overview", href: "/", Icon: LayoutDashboard },
    { label: "Capital Rounds & KYB", href: "/funding", Icon: Landmark },
    { label: "Vendors", href: "/vendors", Icon: Briefcase },
    { label: "Pitch Slots & Arena", href: "/fundraise", Icon: Building2 },
    { label: "Users", href: "/users", Icon: User },
    { label: "Broadcasts & Alerts", href: "/notifications", Icon: Send },
    { label: "Reports & Audit", href: "/reports", Icon: ClipboardList },
    { label: "Platform Settings", href: "/platform-settings", Icon: SettingsIcon },
];

const SIDEBAR_BG = "#0f1012";

function SidebarContent({ onCloseAction, isCollapsed, onToggleCollapse }: {
    onCloseAction: () => void;
    isCollapsed: boolean;
    onToggleCollapse?: () => void;
}) {
    const path = usePathname();
    const { user, logout } = useAuth();
    
    const getInitials = (name: string) => {
        if (!name) return '?';
        const parts = name.trim().split(/\s+/);
        if (parts.length >= 2) {
            return (parts[0][0] + parts[1][0]).toUpperCase();
        }
        return parts[0][0].toUpperCase();
    };

    const handleSignOut = () => {
        logout();
        window.location.href = "/admin/login";
    };

    return (
        <div style={{ display: "flex", flexDirection: "column", height: "100%", overflow: "hidden", background: SIDEBAR_BG }}>
            
            {/* Logo */}
            <div style={{ padding: "28px 24px 20px", display: "flex", alignItems: "center", gap: 12, flexShrink: 0, justifyContent: isCollapsed ? "center" : "flex-start" }}>
                <div
                    style={{
                        width: 32, height: 32, borderRadius: "50%", flexShrink: 0,
                        overflow: "hidden",
                        display: "flex", alignItems: "center", justifyContent: "center",
                        background: "linear-gradient(135deg, #f5c563 0%, #8b6e2f 100%)"
                    }}
                >
                    <img src="/admin/logo.png" alt="FounderHQ Admin Logo" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                </div>
                {!isCollapsed && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} style={{ flex: 1, minWidth: 0 }}>
                        <p style={{ fontSize: 14, fontWeight: 800, letterSpacing: "0.02em", color: "#f5c563", fontFamily: "inherit" }}>Control Centre</p>
                        <p style={{ fontSize: 9, color: "var(--text-secondary)", textTransform: "uppercase", letterSpacing: "0.05em", marginTop: -2 }}>FounderHQ Admin</p>
                    </motion.div>
                )}
                <button onClick={onCloseAction} style={{ background: "none", border: "none", color: "#8a8d90", cursor: "pointer", padding: 4 }} className="lg:hidden">
                    <X size={16} />
                </button>
            </div>

            {/* Nav List */}
            <nav style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: 4, flex: 1 }} className="custom-scrollbar overflow-y-auto">
                {NAV.map(({ label, href, Icon }) => {
                    const active = href === "/" ? path === "/admin" || path === "/admin/" : path.startsWith("/admin" + href);
                    return (
                        <Link key={href} href={href} onClick={onCloseAction} style={{ textDecoration: "none" }}>
                            <motion.div
                                whileTap={{ scale: 0.98 }}
                                title={isCollapsed ? label : ""}
                                style={{
                                    display: "flex", alignItems: "center", gap: 12,
                                    padding: isCollapsed ? "12px 10px" : "12px 16px",
                                    borderRadius: "8px",
                                    background: active ? "rgba(245, 197, 99, 0.1)" : "transparent",
                                    borderLeft: active ? "2px solid #f5c563" : "2px solid transparent",
                                    cursor: "pointer", transition: "all 0.2s ease",
                                    justifyContent: isCollapsed ? "center" : "flex-start"
                                }}
                            >
                                <Icon 
                                    size={16} 
                                    color={active ? "#f5c563" : "#c4c7c5"} 
                                    strokeWidth={active ? 2.5 : 1.8} 
                                    style={{ flexShrink: 0 }}
                                />
                                {!isCollapsed && (
                                    <motion.span
                                        initial={{ opacity: 0 }} animate={{ opacity: 1 }}
                                        style={{
                                            flex: 1, fontSize: 13, fontWeight: active ? 700 : 500,
                                            color: active ? "#f5c563" : "#c4c7c5",
                                            letterSpacing: "-0.01em",
                                        }}
                                    >
                                        {label}
                                    </motion.span>
                                )}
                            </motion.div>
                        </Link>
                    );
                })}

                <div style={{ height: "1px", backgroundColor: "rgba(255,255,255,0.06)", margin: "24px 0 16px" }} />
                
                {/* Logout Button */}
                <button
                    onClick={handleSignOut}
                    style={{
                        width: "100%",
                        display: "flex",
                        alignItems: "center",
                        gap: 12,
                        padding: isCollapsed ? "12px 10px" : "12px 16px",
                        background: "none",
                        border: "none",
                        borderRadius: "8px",
                        cursor: "pointer",
                        justifyContent: isCollapsed ? "center" : "flex-start"
                    }}
                    title={isCollapsed ? "Sign Out" : ""}
                >
                    <LogOut size={16} color="#ef4444" style={{ flexShrink: 0 }} />
                    {!isCollapsed && (
                        <span style={{ fontSize: 13, fontWeight: 550, color: "#ef4444" }}>Sign Out</span>
                    )}
                </button>
            </nav>

            {/* Bottom User Profile Section */}
            {!isCollapsed ? (
                <div style={{ padding: "16px 20px 24px", display: "flex", alignItems: "center", gap: 12, borderTop: "1px solid rgba(255,255,255,0.06)", flexShrink: 0, marginTop: "auto" }}>
                    <div style={{ width: 38, height: 38, borderRadius: "50%", background: "linear-gradient(135deg, #f5c563 0%, #8b6e2f 100%)", display: "flex", alignItems: "center", justifyContent: "center", color: "#0f1012", fontWeight: 800, fontSize: 13, flexShrink: 0 }}>
                        {getInitials(user?.name || "Admin")}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                        <p style={{ fontSize: 13, fontWeight: 700, color: "#ffffff", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{user?.name || "Administrator"}</p>
                        <p style={{ fontSize: 10, color: "#ef4444", marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", display: "flex", alignItems: "center", gap: 4 }}>
                            <ShieldAlert size={10} /> Platform Admin
                        </p>
                    </div>
                </div>
            ) : (
                <div style={{ padding: "16px 0 24px", display: "flex", justifyContent: "center", borderTop: "1px solid rgba(255,255,255,0.06)", flexShrink: 0, marginTop: "auto" }}>
                    <div style={{ width: 34, height: 34, borderRadius: "50%", background: "linear-gradient(135deg, #f5c563 0%, #8b6e2f 100%)", display: "flex", alignItems: "center", justifyContent: "center", color: "#0f1012", fontWeight: 800, fontSize: 11 }}>
                        {getInitials(user?.name || "Admin")}
                    </div>
                </div>
            )}
        </div>
    );
}

export function AdminSidebar({ open, onCloseAction, isCollapsed, onToggleCollapse }: {
    open: boolean;
    onCloseAction: () => void;
    isCollapsed: boolean;
    onToggleCollapse?: () => void;
}) {
    const sidebarWidth = isCollapsed ? 80 : 240;

    const sidebarStyle: React.CSSProperties = {
        flexShrink: 0,
        background: SIDEBAR_BG,
        borderRight: "1px solid rgba(255,255,255,0.05)",
        overflow: "hidden",
    };

    return (
        <>
            {/* Desktop */}
            <div style={{ position: "relative", flexShrink: 0 }} className="hidden lg:block h-full">
                <motion.aside
                    className="flex flex-col h-full"
                    animate={{ width: sidebarWidth }}
                    transition={{ type: "spring", stiffness: 300, damping: 30 }}
                    style={sidebarStyle}
                >
                    <SidebarContent
                        onCloseAction={onCloseAction}
                        isCollapsed={isCollapsed}
                        onToggleCollapse={onToggleCollapse}
                    />
                </motion.aside>

                {/* Toggle Button */}
                {onToggleCollapse && (
                    <button
                        onClick={onToggleCollapse}
                        style={{
                            position: "absolute",
                            right: -12,
                            top: 32,
                            width: 24,
                            height: 24,
                            borderRadius: "50%",
                            background: SIDEBAR_BG,
                            border: "1px solid rgba(255,255,255,0.08)",
                            color: "#c4c7c5",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            cursor: "pointer",
                            zIndex: 50,
                            boxShadow: "0 2px 8px rgba(0,0,0,0.5)",
                            transition: "all 0.2s ease",
                        }}
                        onMouseEnter={(e) => {
                            e.currentTarget.style.color = "#ffffff";
                            e.currentTarget.style.borderColor = "rgba(255,255,255,0.2)";
                        }}
                        onMouseLeave={(e) => {
                            e.currentTarget.style.color = "#c4c7c5";
                            e.currentTarget.style.borderColor = "rgba(255,255,255,0.08)";
                        }}
                    >
                        {isCollapsed ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
                    </button>
                )}
            </div>

            {/* Mobile Drawer */}
            <AnimatePresence>
                {open && (
                    <>
                        <motion.div
                            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            onClick={onCloseAction}
                            style={{ position: "fixed", inset: 0, zIndex: 40, background: "rgba(0,0,0,0.6)", backdropFilter: "blur(4px)" }}
                        />
                        <motion.aside
                            initial={{ x: -80 }} animate={{ x: 0 }} exit={{ x: -80 }}
                            transition={{ type: "spring", stiffness: 380, damping: 40 }}
                            className="lg:hidden flex flex-col h-full"
                            style={{ ...sidebarStyle, width: 80, position: "fixed", left: 0, top: 0, bottom: 0, zIndex: 50 }}
                        >
                            <SidebarContent
                                onCloseAction={onCloseAction}
                                isCollapsed={true}
                            />
                        </motion.aside>
                    </>
                )}
            </AnimatePresence>
        </>
    );
}

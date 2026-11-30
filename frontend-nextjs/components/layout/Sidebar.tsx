"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { 
    ChevronLeft, ChevronRight, LayoutDashboard, TrendingUp, 
    Lightbulb, Landmark, User, Zap, X, Newspaper as NewspaperIcon, 
    MessageCircle as CommunityIcon, MessageSquare as HuddleIcon, Rocket,
    Wallet, Target, Coins, PhoneCall, Settings as SettingsIcon, ShieldCheck,
    FileCheck, Flame, Building2
} from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

const NAV = [
    { label: "Dashboard", href: "/dashboard", Icon: LayoutDashboard },
    { label: "My Company", href: "/company", Icon: Building2 },
    { label: "Terminal", href: "/market", Icon: TrendingUp },
    { label: "News", href: "/news", Icon: NewspaperIcon },
    { label: "Community", href: "/community", Icon: CommunityIcon },
    { label: "Funding Section", href: "/funding", Icon: Landmark },
    { label: "Incubator", href: "/incubator", Icon: Rocket },
    { label: "SAFE Notes", href: "/safe", Icon: FileCheck },
    { label: "Investor Updates", href: "/updates", Icon: Flame },
    { label: "Secure Vault", href: "/vault", Icon: ShieldCheck },
    { label: "Prospects", href: "/prospects", Icon: Target },
    { label: "Advanced Features", href: "/advanced", Icon: Zap },
    { label: "Profile", href: "/profile", Icon: User },
    { label: "Billing & Plans", href: "/billing", Icon: Wallet },
    { label: "Settings", href: "/settings", Icon: SettingsIcon },
];

function SidebarContent({ onCloseAction, huddleActive, isCollapsed, onToggleCollapse }: {
    onCloseAction: () => void;
    huddleActive?: boolean;
    isCollapsed: boolean;
    onToggleCollapse?: () => void;
}) {
    const path = usePathname();
    const { user } = useAuth();

    // Pull from localStorage for fast sync, fallback to user context
    const storedUser = typeof window !== 'undefined' ? localStorage.getItem('auth_user') : null;
    const userObj = storedUser ? JSON.parse(storedUser) : null;
    const nameToUse = userObj?.name || user?.name || 'Founder';
    
    // Get initials for avatar
    const getInitials = (name: string) => {
        if (!name) return '?';
        const parts = name.trim().split(/\s+/);
        if (parts.length >= 2) {
            return (parts[0][0] + parts[1][0]).toUpperCase();
        }
        return parts[0][0].toUpperCase();
    };

    return (
        <div style={{ display: "flex", flexDirection: "column", height: "100%", overflow: "hidden", background: "var(--surface-1)" }}>
            
            {/* Logo */}
            <div style={{ padding: "28px 24px 20px", display: "flex", alignItems: "center", gap: 12, flexShrink: 0, justifyContent: isCollapsed ? "center" : "flex-start" }}>
                <div
                    style={{
                        width: 32, height: 32, borderRadius: "50%", flexShrink: 0,
                        overflow: "hidden",
                        display: "flex", alignItems: "center", justifyContent: "center",
                    }}
                >
                    <img src="/logo.png" alt="FounderHQ Logo" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                </div>
                {!isCollapsed && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} style={{ flex: 1, minWidth: 0 }}>
                        <p style={{ fontSize: 14, fontWeight: 800, letterSpacing: "0.02em", color: "var(--text-primary)", fontFamily: "inherit" }}>FounderHQ</p>
                    </motion.div>
                )}
                <button onClick={onCloseAction} style={{ background: "none", border: "none", color: "var(--text-tertiary)", cursor: "pointer", padding: 4 }} className="lg:hidden">
                    <X size={16} />
                </button>
            </div>

            {/* Nav List */}
            <nav style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: 4, flex: 1 }} className="custom-scrollbar overflow-y-auto">
                {NAV.map(({ label, href, Icon }) => {
                    const active = path.startsWith(href) || (href === "/advanced" && path.startsWith("/rnd"));
                    return (
                        <Link key={href} href={href} onClick={onCloseAction} style={{ textDecoration: "none" }}>
                            <motion.div
                                whileTap={{ scale: 0.98 }}
                                title={isCollapsed ? label : ""}
                                style={{
                                    display: "flex", alignItems: "center", gap: 12,
                                    padding: isCollapsed ? "12px 10px" : "12px 16px",
                                    borderRadius: "8px",
                                    background: active ? "var(--border-subtle)" : "transparent",
                                    borderLeft: active ? "2px solid var(--accent-violet)" : "2px solid transparent",
                                    cursor: "pointer", transition: "all 0.2s ease",
                                    justifyContent: isCollapsed ? "center" : "flex-start"
                                }}
                            >
                                <Icon 
                                    size={16} 
                                    color={active ? "var(--accent-violet)" : "var(--text-secondary)"} 
                                    strokeWidth={active ? 2.5 : 1.8} 
                                    style={{ flexShrink: 0 }}
                                />
                                {!isCollapsed && (
                                    <motion.span
                                        initial={{ opacity: 0 }} animate={{ opacity: 1 }}
                                        style={{
                                            flex: 1, fontSize: 13, fontWeight: active ? 700 : 500,
                                            color: active ? "var(--accent-violet)" : "var(--text-secondary)",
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

                {/* Direct Messages Link */}
                {(() => {
                    const active = path === "/messages";
                    return (
                        <Link
                            href="/message"
                            onClick={onCloseAction}
                            style={{ textDecoration: "none" }}
                        >
                            <motion.div
                                whileTap={{ scale: 0.98 }}
                                title={isCollapsed ? "Direct Messages" : ""}
                                style={{
                                    display: "flex", alignItems: "center", gap: 12,
                                    padding: isCollapsed ? "12px 10px" : "12px 16px",
                                    borderRadius: "8px",
                                    background: active ? "var(--border-subtle)" : "transparent",
                                    borderLeft: active ? "2px solid var(--accent-violet)" : "2px solid transparent",
                                    cursor: "pointer", transition: "all 0.2s ease",
                                    justifyContent: isCollapsed ? "center" : "flex-start"
                                }}
                            >
                                <CommunityIcon 
                                    size={16} 
                                    color={active ? "var(--accent-violet)" : "var(--text-secondary)"} 
                                    strokeWidth={active ? 2.5 : 1.8}
                                    style={{ flexShrink: 0 }}
                                />
                                {!isCollapsed && (
                                    <motion.span
                                        initial={{ opacity: 0 }} animate={{ opacity: 1 }}
                                        style={{
                                            flex: 1, fontSize: 13, fontWeight: active ? 700 : 500,
                                            color: active ? "var(--accent-violet)" : "var(--text-secondary)",
                                            letterSpacing: "-0.01em",
                                        }}
                                    >
                                        Messages
                                    </motion.span>
                                )}
                            </motion.div>
                        </Link>
                    );
                })()}

                {/* Huddle Link */}
                {(() => {
                    const active = path.startsWith("/huddle");
                    return (
                        <Link
                            href="/huddle"
                            onClick={onCloseAction}
                            style={{ textDecoration: "none" }}
                        >
                            <motion.div
                                whileTap={{ scale: 0.98 }}
                                title={isCollapsed ? "Huddle" : ""}
                                style={{
                                    display: "flex", alignItems: "center", gap: 12,
                                    padding: isCollapsed ? "12px 10px" : "12px 16px",
                                    borderRadius: "8px",
                                    background: active ? "var(--border-subtle)" : "transparent",
                                    borderLeft: active ? "2px solid var(--accent-violet)" : "2px solid transparent",
                                    cursor: "pointer", transition: "all 0.2s ease",
                                    justifyContent: isCollapsed ? "center" : "flex-start"
                                }}
                            >
                                <HuddleIcon 
                                    size={16} 
                                    color={active ? "var(--accent-violet)" : "var(--text-secondary)"} 
                                    strokeWidth={active ? 2.5 : 1.8}
                                    style={{ flexShrink: 0 }}
                                />
                                {!isCollapsed && (
                                    <motion.span
                                        initial={{ opacity: 0 }} animate={{ opacity: 1 }}
                                        style={{
                                            flex: 1, fontSize: 13, fontWeight: active ? 700 : 500,
                                            color: active ? "var(--accent-violet)" : "var(--text-secondary)",
                                            letterSpacing: "-0.01em",
                                        }}
                                    >
                                        Huddle
                                    </motion.span>
                                )}
                            </motion.div>
                        </Link>
                    );
                })()}
            </nav>



            {/* Bottom User Profile Section */}
            {!isCollapsed ? (
                <div style={{ padding: "16px 20px 24px", display: "flex", alignItems: "center", gap: 12, borderTop: "1px solid var(--border-default)", flexShrink: 0, marginTop: "auto" }}>
                    <div style={{ width: 38, height: 38, borderRadius: "50%", background: "var(--accent-violet)", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--surface-0)", fontWeight: 800, fontSize: 13, flexShrink: 0 }}>
                        {getInitials(nameToUse)}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                        <p style={{ fontSize: 13, fontWeight: 700, color: "var(--text-primary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{nameToUse}</p>
                        <p style={{ fontSize: 10, color: "var(--text-tertiary)", marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>@{userObj?.username || userObj?.email?.split('@')[0] || 'founder'}</p>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                        <ThemeToggle />
                    </div>
                </div>
            ) : (
                <div style={{ padding: "16px 0 24px", display: "flex", flexDirection: "column", alignItems: "center", gap: 10, borderTop: "1px solid var(--border-default)", flexShrink: 0, marginTop: "auto" }}>
                    <div style={{ width: 34, height: 34, borderRadius: "50%", background: "var(--accent-violet)", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--surface-0)", fontWeight: 800, fontSize: 11 }}>
                        {getInitials(nameToUse)}
                    </div>
                    <ThemeToggle />
                </div>
            )}
        </div>
    );
}

export function Sidebar({ open, onCloseAction, onHuddleToggle, huddleActive, isCollapsed, onToggleCollapse }: {
    open: boolean;
    onCloseAction: () => void;
    onHuddleToggle?: () => void;
    huddleActive?: boolean;
    isCollapsed: boolean;
    onToggleCollapse?: () => void;
}) {
    const sidebarWidth = isCollapsed ? 80 : 240;

    const sidebarStyle: React.CSSProperties = {
        flexShrink: 0,
        background: "var(--surface-1)",
        borderRight: "1px solid var(--border-default)",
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
                        huddleActive={huddleActive}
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
                            background: "var(--surface-1)",
                            border: "1px solid var(--border-default)",
                            color: "var(--text-secondary)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            cursor: "pointer",
                            zIndex: 50,
                            boxShadow: "0 2px 8px rgba(0,0,0,0.15)",
                            transition: "all 0.2s ease",
                        }}
                        onMouseEnter={(e) => {
                            e.currentTarget.style.color = "var(--text-primary)";
                            e.currentTarget.style.borderColor = "var(--border-hover)";
                        }}
                        onMouseLeave={(e) => {
                            e.currentTarget.style.color = "var(--text-secondary)";
                            e.currentTarget.style.borderColor = "var(--border-default)";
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
                                huddleActive={huddleActive}
                                isCollapsed={true}
                            />
                        </motion.aside>
                    </>
                )}
            </AnimatePresence>
        </>
    );
}

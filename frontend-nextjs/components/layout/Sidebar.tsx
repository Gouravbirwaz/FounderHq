"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
    ChevronLeft, ChevronRight, LayoutDashboard, TrendingUp,
    Landmark, User, Zap, X, Newspaper as NewspaperIcon,
    MessageCircle as CommunityIcon, MessageSquare as HuddleIcon, Rocket,
    Wallet, Target, Settings as SettingsIcon, ShieldCheck,
    FileCheck, Flame, Building2, Briefcase, LogOut, Sparkles
} from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

const NAV_GROUPS = [
    {
        section: "Workspace",
        items: [
            { label: "Dashboard", href: "/dashboard", Icon: LayoutDashboard },
            { label: "FounderHQ Agent", href: "/agent", Icon: Sparkles },
            { label: "My Company", href: "/company", Icon: Building2 },
            { label: "Investor Updates", href: "/updates", Icon: Flame },
        ],
    },
    {
        section: "Capital & Legal",
        items: [
            { label: "Funding Section", href: "/funding", Icon: Landmark },
            { label: "SAFE Notes", href: "/safe", Icon: FileCheck },
            { label: "Secure Vault", href: "/vault", Icon: ShieldCheck },
            { label: "Terminal", href: "/market", Icon: TrendingUp },
        ],
    },
    {
        section: "Network",
        items: [
            { label: "Prospects", href: "/prospects", Icon: Target },
            { label: "Huddle", href: "/huddle", Icon: HuddleIcon },
            { label: "Messages", href: "/message", Icon: CommunityIcon },
            { label: "Community", href: "/community", Icon: CommunityIcon },
            { label: "Incubator", href: "/incubator", Icon: Rocket },
            { label: "Vendor Marketplace", href: "/vendors", Icon: Briefcase },
            { label: "News", href: "/news", Icon: NewspaperIcon },
            { label: "Advanced Features", href: "/advanced", Icon: Zap },
        ],
    },
    {
        section: "Account",
        items: [
            { label: "Profile", href: "/profile", Icon: User },
            { label: "Billing & Plans", href: "/billing", Icon: Wallet },
            { label: "Settings", href: "/settings", Icon: SettingsIcon },
        ],
    },
];

const VENDOR_NAV = [
    { label: "Vendor Dashboard", href: "/vendors/dashboard", Icon: Briefcase },
    { label: "Onboarding & KYB", href: "/vendors/register", Icon: ShieldCheck },
    { label: "Vendor Directory", href: "/vendors", Icon: Building2 },
];

function SidebarContent({ onCloseAction, isCollapsed }: {
    onCloseAction: () => void;
    huddleActive?: boolean;
    isCollapsed: boolean;
    onToggleCollapse?: () => void;
}) {
    const path = usePathname();
    const router = useRouter();
    const { user, logout } = useAuth();

    const storedUser = typeof window !== "undefined" ? localStorage.getItem("auth_user") : null;
    const userObj = storedUser ? JSON.parse(storedUser) : null;
    const nameToUse = userObj?.name || user?.name || "Founder";
    const effectiveRole = (user?.role || userObj?.role || "founder").toLowerCase();
    const isVendor = effectiveRole === "vendor";

    const handleLogout = () => {
        logout();
        onCloseAction();
        router.push("/login");
    };

    const getInitials = (name: string) => {
        if (!name) return "?";
        const parts = name.trim().split(/\s+/);
        if (parts.length >= 2) {
            return (parts[0][0] + parts[1][0]).toUpperCase();
        }
        return parts[0][0].toUpperCase();
    };

    const isItemActive = (href: string) => {
        if (isVendor) {
            return href === "/vendors"
                ? (path === "/vendors" || (path.startsWith("/vendors/") && !path.startsWith("/vendors/dashboard") && !path.startsWith("/vendors/register")))
                : path.startsWith(href);
        }
        if (href === "/message") return path === "/message" || path === "/messages";
        return path.startsWith(href) || (href === "/advanced" && path.startsWith("/rnd"));
    };

    const renderNavLink = ({ label, href, Icon }: { label: string; href: string; Icon: React.ElementType }) => {
        const active = isItemActive(href);
        return (
            <Link key={href} href={href} onClick={onCloseAction} style={{ textDecoration: "none" }}>
                <motion.div
                    whileTap={{ scale: 0.98 }}
                    title={isCollapsed ? label : ""}
                    style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 12,
                        padding: isCollapsed ? "10px" : "9px 14px",
                        borderRadius: "9999px",
                        background: active ? "var(--accent-cta)" : "transparent",
                        border: active ? "1px solid var(--accent-cta)" : "1px solid transparent",
                        cursor: "pointer",
                        transition: "background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease",
                        justifyContent: isCollapsed ? "center" : "flex-start",
                    }}
                >
                    <Icon
                        size={16}
                        color={active ? "var(--accent-contrast)" : "var(--text-secondary)"}
                        strokeWidth={active ? 2.25 : 1.75}
                        style={{ flexShrink: 0 }}
                    />
                    {!isCollapsed && (
                        <span
                            style={{
                                flex: 1,
                                fontSize: 13,
                                fontWeight: active ? 700 : 500,
                                color: active ? "var(--accent-contrast)" : "var(--text-secondary)",
                                letterSpacing: "-0.01em",
                                whiteSpace: "nowrap",
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                            }}
                        >
                            {label}
                        </span>
                    )}
                </motion.div>
            </Link>
        );
    };

    return (
        <div style={{ display: "flex", flexDirection: "column", height: "100%", overflow: "hidden", background: "var(--surface-0)" }}>
            {/* Logo */}
            <div style={{ padding: "22px 20px 16px", display: "flex", alignItems: "center", gap: 12, flexShrink: 0, justifyContent: isCollapsed ? "center" : "flex-start" }}>
                <div
                    style={{
                        width: 34,
                        height: 34,
                        borderRadius: "50%",
                        flexShrink: 0,
                        overflow: "hidden",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        background: "var(--accent-soft)",
                        border: "1px solid var(--accent-border)",
                    }}
                >
                    <img src="/logo.png" alt="FounderHQ Logo" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                </div>
                {!isCollapsed && (
                    <div style={{ flex: 1, minWidth: 0 }}>
                        <p style={{ fontSize: 15, fontWeight: 700, letterSpacing: "-0.01em", color: "var(--text-primary)", margin: 0, lineHeight: 1.2 }}>
                            FounderHQ
                        </p>
                    </div>
                )}
                <button onClick={onCloseAction} style={{ background: "none", border: "none", color: "var(--text-tertiary)", cursor: "pointer", padding: 4 }} className="lg:hidden">
                    <X size={16} />
                </button>
            </div>

            {/* Nav List */}
            <nav style={{ padding: "8px 12px 16px", display: "flex", flexDirection: "column", gap: 14, flex: 1 }} className="custom-scrollbar overflow-y-auto">
                {isVendor ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                        {VENDOR_NAV.map(renderNavLink)}
                    </div>
                ) : (
                    NAV_GROUPS.map((group) => (
                        <div key={group.section} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                            {!isCollapsed && (
                                <p style={{
                                    padding: "4px 12px 2px",
                                    fontSize: 9.5,
                                    fontFamily: "var(--font-mono, 'JetBrains Mono', monospace)",
                                    fontWeight: 700,
                                    letterSpacing: "0.1em",
                                    textTransform: "uppercase",
                                    color: "var(--text-tertiary)",
                                    margin: 0,
                                }}>
                                    {group.section}
                                </p>
                            )}
                            {group.items.map(renderNavLink)}
                        </div>
                    ))
                )}
            </nav>

            {/* Bottom User Profile Section */}
            {!isCollapsed ? (
                <div style={{ padding: "14px 16px 18px", display: "flex", alignItems: "center", gap: 10, borderTop: "1px solid var(--border-default)", flexShrink: 0, marginTop: "auto", background: "var(--card-bg)" }}>
                    <div style={{ width: 34, height: 34, borderRadius: "50%", background: "var(--accent-soft)", border: "1px solid var(--accent-border)", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--text-primary)", fontWeight: 700, fontSize: 12, flexShrink: 0 }}>
                        {getInitials(nameToUse)}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                        <p style={{ fontSize: 13, fontWeight: 600, color: "var(--text-primary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", margin: 0 }}>{nameToUse}</p>
                        <p style={{ fontSize: 10, color: "var(--text-tertiary)", marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", margin: 0 }}>
                            {isVendor ? "Vendor Portal" : `@${userObj?.username || userObj?.email?.split("@")[0] || "founder"}`}
                        </p>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, flexShrink: 0 }}>
                        <ThemeToggle />
                        <button
                            type="button"
                            onClick={handleLogout}
                            title="Sign Out"
                            style={{
                                background: "transparent",
                                border: "1px solid var(--border-default)",
                                borderRadius: 10,
                                width: 34,
                                height: 34,
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                color: "var(--text-secondary)",
                                cursor: "pointer",
                            }}
                        >
                            <LogOut size={14} />
                        </button>
                    </div>
                </div>
            ) : (
                <div style={{ padding: "14px 0 18px", display: "flex", flexDirection: "column", alignItems: "center", gap: 10, borderTop: "1px solid var(--border-default)", flexShrink: 0, marginTop: "auto", background: "var(--card-bg)" }}>
                    <div style={{ width: 34, height: 34, borderRadius: "50%", background: "var(--accent-soft)", border: "1px solid var(--accent-border)", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--text-primary)", fontWeight: 700, fontSize: 11 }}>
                        {getInitials(nameToUse)}
                    </div>
                    <ThemeToggle />
                    <button
                        type="button"
                        onClick={handleLogout}
                        title="Sign Out"
                        style={{
                            background: "transparent",
                            border: "1px solid var(--border-default)",
                            borderRadius: 10,
                            width: 34,
                            height: 34,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            color: "var(--text-secondary)",
                            cursor: "pointer",
                        }}
                    >
                        <LogOut size={14} />
                    </button>
                </div>
            )}
        </div>
    );
}

export function Sidebar({ open, onCloseAction, huddleActive, isCollapsed, onToggleCollapse }: {
    open: boolean;
    onCloseAction: () => void;
    onHuddleToggle?: () => void;
    huddleActive?: boolean;
    isCollapsed: boolean;
    onToggleCollapse?: () => void;
}) {
    const sidebarWidth = isCollapsed ? 80 : 244;

    const sidebarStyle: React.CSSProperties = {
        flexShrink: 0,
        background: "var(--surface-0)",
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
                    transition={{ type: "spring", stiffness: 320, damping: 32 }}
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
                            top: 28,
                            width: 24,
                            height: 24,
                            borderRadius: "50%",
                            background: "var(--card-bg)",
                            border: "1px solid var(--border-default)",
                            color: "var(--text-secondary)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            cursor: "pointer",
                            zIndex: 50,
                            transition: "all 0.15s ease",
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
                            style={{ position: "fixed", inset: 0, zIndex: 40, background: "rgba(0,0,0,0.72)" }}
                        />
                        <motion.aside
                            initial={{ x: -244 }} animate={{ x: 0 }} exit={{ x: -244 }}
                            transition={{ type: "spring", stiffness: 380, damping: 40 }}
                            className="lg:hidden flex flex-col h-full"
                            style={{ ...sidebarStyle, width: 244, position: "fixed", left: 0, top: 0, bottom: 0, zIndex: 50 }}
                        >
                            <SidebarContent
                                onCloseAction={onCloseAction}
                                huddleActive={huddleActive}
                                isCollapsed={false}
                            />
                        </motion.aside>
                    </>
                )}
            </AnimatePresence>
        </>
    );
}

"use client";
import React, { useState, useEffect } from "react";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { GlassCard } from "@/components/ui/GlassCard";
import { ShieldBadge } from "@/components/ui/ShieldBadge";
import { NeonButton } from "@/components/ui/NeonButton";
import { apiFetch } from "@/lib/api";
import { 
    Search, Filter, CheckCircle2, XCircle, AlertCircle, 
    Trash2, Shield, User as UserIcon, Coins, Landmark, 
    X, Loader2, Sparkles, Check, Edit3, Settings, ShieldCheck,
    Mail, Phone, Briefcase, FileText, ChevronRight
} from "lucide-react";
import { toast, ToastProvider } from "@/components/ui/Toast";

const T = {
    gold: "#f5c563",
    rose: "#f87171",
    emerald: "#4ade80",
    cyan: "#7de8e8",
    textSub: "#a09b90",
    border: "rgba(255,255,255,0.06)",
    bgDark: "#08080a",
    bgCard: "#0f0f12"
};

export default function UserManagementPage() {
    const [users, setUsers] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState("");
    const [search, setSearch] = useState("");
    const [roleFilter, setRoleFilter] = useState("all");

    // Modal state
    const [inspectingUser, setInspectingUser] = useState<any | null>(null);
    const [saveLoading, setSaveLoading] = useState(false);
    const [deleteLoading, setDeleteLoading] = useState(false);
    const [confirmDelete, setConfirmDelete] = useState(false);

    // Edit form fields
    const [editForm, setEditForm] = useState({
        name: "",
        email: "",
        phone_number: "",
        role: "founder",
        company: "",
        bio: "",
        is_verified: false,
        vetting_badge: false,
        is_accredited_investor: false,
        kyc_verified: false,
        kyb_verified: false,
        is_pro: false,
        call_credits: 0.0,
        cash_balance: 0.0,
        realized_pnl: 0.0
    });

    const fetchUsers = async () => {
        setLoading(true);
        try {
            const data = await apiFetch(`/auth/admin/users?role=${roleFilter}&search=${search}`);
            setUsers(data);
        } catch (err: any) {
            toast("error", "Error Loading Users", err.message || "Failed to load user database.");
        } finally {
            setLoading(false);
        }
    };

    // Debounce search input
    useEffect(() => {
        const handler = setTimeout(() => {
            setSearch(searchQuery);
        }, 300);
        return () => clearTimeout(handler);
    }, [searchQuery]);

    useEffect(() => {
        fetchUsers();
    }, [roleFilter, search]);

    const handleToggleVetted = async (user: any) => {
        try {
            const nextVetted = !user.vetting_badge;
            await apiFetch(`/auth/admin/users/${user.id}`, {
                method: "PUT",
                body: JSON.stringify({ vetting_badge: nextVetted })
            });
            toast("success", "Vetting Updated", `${user.name}'s vetting status has been updated.`);
            fetchUsers();
        } catch (err: any) {
            toast("error", "Update Failed", err.message || "Failed to update vetting status.");
        }
    };

    const handleToggleAccredited = async (user: any) => {
        try {
            const nextAcc = !user.is_accredited_investor;
            await apiFetch(`/auth/admin/users/${user.id}`, {
                method: "PUT",
                body: JSON.stringify({ is_accredited_investor: nextAcc })
            });
            toast("success", "Accreditation Updated", `${user.name}'s accredited status has been updated.`);
            fetchUsers();
        } catch (err: any) {
            toast("error", "Update Failed", err.message || "Failed to update accreditation.");
        }
    };

    const handleRoleChange = async (user: any, newRole: string) => {
        try {
            await apiFetch(`/auth/admin/users/${user.id}`, {
                method: "PUT",
                body: JSON.stringify({ role: newRole })
            });
            toast("success", "Role Updated", `${user.name}'s role has been set to ${newRole.toUpperCase()}.`);
            fetchUsers();
        } catch (err: any) {
            toast("error", "Update Failed", err.message || "Failed to update role.");
        }
    };

    const handleOpenInspect = (user: any) => {
        setInspectingUser(user);
        setConfirmDelete(false);
        setEditForm({
            name: user.name || "",
            email: user.email || "",
            phone_number: user.phone_number || "",
            role: user.role || "founder",
            company: user.company || "",
            bio: user.bio || "",
            is_verified: !!user.is_verified,
            vetting_badge: !!user.vetting_badge,
            is_accredited_investor: !!user.is_accredited_investor,
            kyc_verified: !!user.kyc_verified,
            kyb_verified: !!user.kyb_verified,
            is_pro: !!user.is_pro,
            call_credits: Number(user.call_credits || 0),
            cash_balance: Number(user.cash_balance || 0),
            realized_pnl: Number(user.realized_pnl || 0)
        });
    };

    const handleSaveUser = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!inspectingUser) return;
        setSaveLoading(true);
        try {
            await apiFetch(`/auth/admin/users/${inspectingUser.id}`, {
                method: "PUT",
                body: JSON.stringify(editForm)
            });
            toast("success", "User Updated Successfully", `${editForm.name}'s account details have been saved.`);
            setInspectingUser(null);
            fetchUsers();
        } catch (err: any) {
            toast("error", "Save Failed", err.message || "Failed to save user adjustments.");
        } finally {
            setSaveLoading(false);
        }
    };

    const handleDeleteUser = async () => {
        if (!inspectingUser) return;
        setDeleteLoading(true);
        try {
            await apiFetch(`/auth/admin/users/${inspectingUser.id}`, {
                method: "DELETE"
            });
            toast("success", "User Deleted", `${inspectingUser.name} has been removed from the platform.`);
            setInspectingUser(null);
            fetchUsers();
        } catch (err: any) {
            toast("error", "Deletion Failed", err.message || "Failed to delete user account.");
        } finally {
            setDeleteLoading(false);
        }
    };

    return (
        <AdminLayout>
            <ToastProvider />
            <div style={{ maxWidth: 1200, margin: "0 auto", display: "flex", flexDirection: "column", gap: 32, padding: "0 20px 40px 20px" }}>
                
                {/* Page Header */}
                <div style={{ borderBottom: `1px solid ${T.border}`, paddingBottom: 20, display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
                    <div>
                        <h1 style={{ fontFamily: "Outfit, sans-serif", fontSize: 28, fontWeight: 800, color: "#f0ede6", margin: 0 }}>
                            User Administration
                        </h1>
                        <p style={{ fontFamily: "monospace", fontSize: 10, color: T.textSub, marginTop: 8, letterSpacing: "0.06em" }}>
                            Account Inspections · Compliance Audits · Direct Balance Overrides · Support Desk Control
                        </p>
                    </div>
                    <span style={{ fontSize: 11, fontFamily: "monospace", color: T.cyan, border: `1px dashed rgba(125,232,232,0.2)`, padding: "6px 12px", borderRadius: 6, background: "rgba(125,232,232,0.02)" }}>
                        System Operator Connected
                    </span>
                </div>

                {/* Filters Row */}
                <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "center" }}>
                    <div style={{ position: "relative", flex: 1, minWidth: 280 }}>
                        <Search size={14} style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)", color: T.textSub }} />
                        <input
                            type="text"
                            placeholder="Search by name, email, or company..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            style={{
                                width: "100%",
                                padding: "12px 14px 12px 42px",
                                background: "#0f0f12",
                                border: "1px solid rgba(255,255,255,0.06)",
                                color: "#f0ede6",
                                borderRadius: "10px",
                                outline: "none",
                                fontSize: 13,
                                transition: "all 0.2s",
                            }}
                            onFocus={(e) => e.target.style.borderColor = T.gold}
                            onBlur={(e) => e.target.style.borderColor = "rgba(255,255,255,0.06)"}
                        />
                    </div>
                    
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <Filter size={14} style={{ color: T.textSub }} />
                        <select
                            value={roleFilter}
                            onChange={(e) => setRoleFilter(e.target.value)}
                            style={{
                                padding: "12px 16px",
                                background: "#0f0f12",
                                border: "1px solid rgba(255,255,255,0.06)",
                                color: "#f0ede6",
                                borderRadius: "10px",
                                outline: "none",
                                fontSize: 13,
                                cursor: "pointer"
                            }}
                        >
                            <option value="all">All Roles</option>
                            <option value="founder">Founders</option>
                            <option value="investor">Investors</option>
                            <option value="mentor">Mentors</option>
                            <option value="student">Students</option>
                            <option value="admin">Administrators</option>
                        </select>
                    </div>
                </div>

                {/* Users Table */}
                <GlassCard style={{ padding: 0 }}>
                    <div style={{ overflowX: "auto" }}>
                        <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
                            <thead>
                                <tr style={{ borderBottom: `1px solid ${T.border}`, background: "rgba(255,255,255,0.01)" }}>
                                    <th style={{ padding: "16px 20px", fontSize: 10, fontFamily: "monospace", color: T.textSub, textTransform: "uppercase" }}>User Profile</th>
                                    <th style={{ padding: "16px 20px", fontSize: 10, fontFamily: "monospace", color: T.textSub, textTransform: "uppercase" }}>System Role</th>
                                    <th style={{ padding: "16px 20px", fontSize: 10, fontFamily: "monospace", color: T.textSub, textTransform: "uppercase" }}>Company / Entity</th>
                                    <th style={{ padding: "16px 20px", fontSize: 10, fontFamily: "monospace", color: T.textSub, textTransform: "uppercase", textAlign: "center" }}>Vetting Badge</th>
                                    <th style={{ padding: "16px 20px", fontSize: 10, fontFamily: "monospace", color: T.textSub, textTransform: "uppercase", textAlign: "center" }}>Accredited</th>
                                    <th style={{ padding: "16px 20px", fontSize: 10, fontFamily: "monospace", color: T.textSub, textTransform: "uppercase", textAlign: "center" }}>Plan Tier</th>
                                    <th style={{ padding: "16px 20px", fontSize: 10, fontFamily: "monospace", color: T.textSub, textTransform: "uppercase", textAlign: "right" }}>Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {loading ? (
                                    <tr>
                                        <td colSpan={7} style={{ padding: "80px 0", textAlign: "center" }}>
                                            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
                                                <Loader2 size={24} className="animate-spin" style={{ color: T.gold }} />
                                                <span style={{ fontFamily: "monospace", fontSize: 12, color: T.textSub }}>Querying core repository...</span>
                                            </div>
                                        </td>
                                    </tr>
                                ) : users.length === 0 ? (
                                    <tr>
                                        <td colSpan={7} style={{ padding: "60px", textAlign: "center", color: T.textSub, fontFamily: "monospace", fontSize: 12 }}>
                                            No user records match current search or filters.
                                        </td>
                                    </tr>
                                ) : (
                                    users.map((user, i) => (
                                        <tr key={user.id} style={{ borderBottom: i === users.length - 1 ? "none" : `1px solid ${T.border}`, transition: "background-color 0.2s" }} className="hover:bg-white/[0.01]">
                                            <td style={{ padding: "16px 20px" }}>
                                                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                                                    <div style={{
                                                        width: 32, height: 32, borderRadius: "50%", 
                                                        background: "linear-gradient(135deg, rgba(245,197,99,0.1) 0%, rgba(125,232,232,0.1) 100%)",
                                                        border: "1px solid rgba(255,255,255,0.06)",
                                                        display: "flex", alignItems: "center", justifyContent: "center",
                                                        fontSize: 12, fontWeight: 700, color: "#ffffff"
                                                    }}>
                                                        {user.avatar_url ? (
                                                            <img src={user.avatar_url} alt="" style={{ width: "100%", height: "100%", borderRadius: "50%", objectFit: "cover" }} />
                                                        ) : (
                                                            user.name.charAt(0).toUpperCase()
                                                        )}
                                                    </div>
                                                    <div>
                                                        <div style={{ fontWeight: 650, color: "#ffffff", fontSize: 14 }}>{user.name}</div>
                                                        <div style={{ color: T.textSub, fontSize: 11, fontFamily: "monospace", marginTop: 2 }}>{user.email}</div>
                                                    </div>
                                                </div>
                                            </td>
                                            <td style={{ padding: "16px 20px" }}>
                                                <select
                                                    value={user.role}
                                                    onChange={(e) => handleRoleChange(user, e.target.value)}
                                                    style={{
                                                        background: "#08080a",
                                                        border: "1px solid rgba(255,255,255,0.06)",
                                                        color: user.role === "admin" ? T.rose : user.role === "investor" ? T.cyan : T.gold,
                                                        padding: "4px 8px",
                                                        fontSize: 12,
                                                        fontFamily: "monospace",
                                                        borderRadius: 6,
                                                        cursor: "pointer",
                                                        outline: "none"
                                                    }}
                                                >
                                                    <option value="founder">founder</option>
                                                    <option value="investor">investor</option>
                                                    <option value="mentor">mentor</option>
                                                    <option value="student">student</option>
                                                    <option value="admin">admin</option>
                                                </select>
                                            </td>
                                            <td style={{ padding: "16px 20px", fontFamily: "monospace", fontSize: 12, color: "#f0ede6" }}>
                                                {user.company || <span style={{ color: T.textSub, opacity: 0.5 }}>—</span>}
                                            </td>
                                            <td style={{ padding: "16px 20px", textAlign: "center" }}>
                                                <button
                                                    onClick={() => handleToggleVetted(user)}
                                                    style={{ background: "none", border: "none", cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center" }}
                                                    title="Toggle vetting badge override"
                                                >
                                                    <ShieldBadge verified={user.vetting_badge} size={18} />
                                                </button>
                                            </td>
                                            <td style={{ padding: "16px 20px", textAlign: "center" }}>
                                                <button
                                                    onClick={() => handleToggleAccredited(user)}
                                                    style={{
                                                        background: "none",
                                                        border: "none",
                                                        cursor: "pointer",
                                                        color: user.is_accredited_investor ? T.emerald : T.textSub
                                                    }}
                                                    title="Toggle accredited status"
                                                >
                                                    {user.is_accredited_investor ? <CheckCircle2 size={16} /> : <XCircle size={16} style={{ opacity: 0.3 }} />}
                                                </button>
                                            </td>
                                            <td style={{ padding: "16px 20px", textAlign: "center" }}>
                                                <span style={{ 
                                                    fontSize: 10, fontFamily: "monospace", fontWeight: 700,
                                                    padding: "3px 8px", borderRadius: 4,
                                                    background: user.is_pro ? "rgba(245,197,99,0.1)" : "rgba(255,255,255,0.03)",
                                                    border: user.is_pro ? `1px solid rgba(245,197,99,0.2)` : `1px solid rgba(255,255,255,0.05)`,
                                                    color: user.is_pro ? T.gold : T.textSub
                                                }}>
                                                    {user.is_pro ? "PRO TIER" : "BASIC"}
                                                </span>
                                            </td>
                                            <td style={{ padding: "16px 20px", textAlign: "right" }}>
                                                <button
                                                    onClick={() => handleOpenInspect(user)}
                                                    style={{
                                                        background: "rgba(255,255,255,0.02)",
                                                        border: "1px solid rgba(255,255,255,0.06)",
                                                        color: "#ffffff",
                                                        padding: "6px 14px",
                                                        fontSize: 11,
                                                        fontFamily: "monospace",
                                                        cursor: "pointer",
                                                        borderRadius: 6,
                                                        display: "inline-flex",
                                                        alignItems: "center",
                                                        gap: 6,
                                                        transition: "all 0.2s"
                                                    }}
                                                    className="hover:bg-white/[0.08] hover:border-white/20"
                                                >
                                                    <Settings size={12} /> Inspect
                                                </button>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </GlassCard>
            </div>

            {/* Inspect & Edit User Modal */}
            {inspectingUser && (
                <div style={{
                    position: "fixed", top: 0, left: 0, right: 0, bottom: 0,
                    background: "rgba(0, 0, 0, 0.8)", backdropFilter: "blur(12px)",
                    display: "flex", alignItems: "center", justifyContent: "center",
                    zIndex: 1000, padding: 20
                }}>
                    <div style={{
                        background: "#0c0c0f",
                        border: "1px solid rgba(255, 255, 255, 0.08)",
                        borderRadius: 20,
                        width: "100%",
                        maxWidth: 820,
                        maxHeight: "92vh",
                        overflowY: "auto",
                        position: "relative",
                        boxShadow: "0 24px 60px rgba(0,0,0,0.6), 0 0 80px rgba(245,197,99,0.02)"
                    }} className="custom-scrollbar">
                        
                        {/* Modal Header */}
                        <div style={{
                            padding: "24px 32px",
                            borderBottom: "1px solid rgba(255,255,255,0.06)",
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            background: "rgba(255,255,255,0.01)"
                        }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                                <div style={{ background: "rgba(245,197,99,0.1)", padding: 10, borderRadius: 10, color: T.gold }}>
                                    <UserIcon size={18} />
                                </div>
                                <div>
                                    <h2 style={{ fontFamily: "Outfit, sans-serif", fontSize: 20, fontWeight: 800, color: "#ffffff", margin: 0 }}>
                                        Inspect Account
                                    </h2>
                                    <p style={{ fontFamily: "monospace", fontSize: 10, color: T.textSub, marginTop: 4, letterSpacing: "0.02em" }}>
                                        UID: {inspectingUser.id}
                                    </p>
                                </div>
                            </div>
                            <button
                                onClick={() => setInspectingUser(null)}
                                style={{ background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.06)", cursor: "pointer", color: T.textSub, padding: 8, borderRadius: "50%", display: "flex", transition: "color 0.2s" }}
                                className="hover:text-white"
                            >
                                <X size={16} />
                            </button>
                        </div>

                        {/* Modal Form */}
                        <form onSubmit={handleSaveUser} style={{ padding: "32px" }}>
                            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))", gap: 28 }}>
                                
                                {/* Left Section - Core Credentials */}
                                <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                                    <h3 style={{ fontFamily: "monospace", fontSize: 11, color: T.gold, textTransform: "uppercase", letterSpacing: "0.08em", margin: "0 0 4px 0", borderBottom: `1px solid rgba(255,255,255,0.04)`, paddingBottom: 6 }}>
                                        Identity & Contacts
                                    </h3>
                                    
                                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                                        <label style={{ fontFamily: "monospace", fontSize: 10, textTransform: "uppercase", color: T.textSub }}>Full Name</label>
                                        <div style={{ position: "relative" }}>
                                            <input
                                                type="text"
                                                required
                                                value={editForm.name}
                                                onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                                                style={{ width: "100%", padding: "10px 12px", background: "#060608", border: "1px solid rgba(255,255,255,0.06)", color: "#f0ede6", borderRadius: 8, outline: "none", fontSize: 13 }}
                                            />
                                        </div>
                                    </div>

                                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                                        <label style={{ fontFamily: "monospace", fontSize: 10, textTransform: "uppercase", color: T.textSub }}>Primary Email</label>
                                        <div style={{ position: "relative" }}>
                                            <Mail size={13} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: T.textSub }} />
                                            <input
                                                type="email"
                                                required
                                                value={editForm.email}
                                                onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                                                style={{ width: "100%", padding: "10px 12px 10px 34px", background: "#060608", border: "1px solid rgba(255,255,255,0.06)", color: "#f0ede6", borderRadius: 8, outline: "none", fontSize: 13 }}
                                            />
                                        </div>
                                    </div>

                                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                                        <label style={{ fontFamily: "monospace", fontSize: 10, textTransform: "uppercase", color: T.textSub }}>Phone Number</label>
                                        <div style={{ position: "relative" }}>
                                            <Phone size={13} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: T.textSub }} />
                                            <input
                                                type="text"
                                                value={editForm.phone_number}
                                                onChange={(e) => setEditForm({ ...editForm, phone_number: e.target.value })}
                                                style={{ width: "100%", padding: "10px 12px 10px 34px", background: "#060608", border: "1px solid rgba(255,255,255,0.06)", color: "#f0ede6", borderRadius: 8, outline: "none", fontSize: 13 }}
                                            />
                                        </div>
                                    </div>

                                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                                        <label style={{ fontFamily: "monospace", fontSize: 10, textTransform: "uppercase", color: T.textSub }}>Company / Venture</label>
                                        <div style={{ position: "relative" }}>
                                            <Briefcase size={13} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: T.textSub }} />
                                            <input
                                                type="text"
                                                value={editForm.company}
                                                onChange={(e) => setEditForm({ ...editForm, company: e.target.value })}
                                                style={{ width: "100%", padding: "10px 12px 10px 34px", background: "#060608", border: "1px solid rgba(255,255,255,0.06)", color: "#f0ede6", borderRadius: 8, outline: "none", fontSize: 13 }}
                                            />
                                        </div>
                                    </div>

                                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                                        <label style={{ fontFamily: "monospace", fontSize: 10, textTransform: "uppercase", color: T.textSub }}>Bio Narrative</label>
                                        <textarea
                                            rows={3}
                                            value={editForm.bio}
                                            onChange={(e) => setEditForm({ ...editForm, bio: e.target.value })}
                                            style={{ width: "100%", padding: "10px 12px", background: "#060608", border: "1px solid rgba(255,255,255,0.06)", color: "#f0ede6", borderRadius: 8, outline: "none", fontSize: 13, resize: "none", fontFamily: "sans-serif" }}
                                        />
                                    </div>

                                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                                        <label style={{ fontFamily: "monospace", fontSize: 10, textTransform: "uppercase", color: T.textSub }}>Account Platform Role</label>
                                        <select
                                            value={editForm.role}
                                            onChange={(e) => setEditForm({ ...editForm, role: e.target.value })}
                                            style={{ width: "100%", padding: "10px 12px", background: "#060608", border: "1px solid rgba(255,255,255,0.06)", color: "#f0ede6", borderRadius: 8, outline: "none", fontSize: 13 }}
                                        >
                                            <option value="founder">founder</option>
                                            <option value="investor">investor</option>
                                            <option value="mentor">mentor</option>
                                            <option value="student">student</option>
                                            <option value="admin">admin</option>
                                        </select>
                                    </div>
                                </div>

                                {/* Right Section - Compliance & Financial Controls */}
                                <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                                    <h3 style={{ fontFamily: "monospace", fontSize: 11, color: T.gold, textTransform: "uppercase", letterSpacing: "0.08em", margin: "0 0 4px 0", borderBottom: `1px solid rgba(255,255,255,0.04)`, paddingBottom: 6 }}>
                                        Compliance & Overrides
                                    </h3>

                                    {/* Checklist Overrides */}
                                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                                        <label style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", background: "#060608", border: "1px solid rgba(255,255,255,0.04)", borderRadius: 8, cursor: "pointer" }}>
                                            <input
                                                type="checkbox"
                                                checked={editForm.vetting_badge}
                                                onChange={(e) => setEditForm({ ...editForm, vetting_badge: e.target.checked })}
                                                style={{ accentColor: T.gold }}
                                            />
                                            <span style={{ fontSize: 12, color: "#ffffff" }}>Vetting Badge</span>
                                        </label>

                                        <label style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", background: "#060608", border: "1px solid rgba(255,255,255,0.04)", borderRadius: 8, cursor: "pointer" }}>
                                            <input
                                                type="checkbox"
                                                checked={editForm.is_accredited_investor}
                                                onChange={(e) => setEditForm({ ...editForm, is_accredited_investor: e.target.checked })}
                                                style={{ accentColor: T.gold }}
                                            />
                                            <span style={{ fontSize: 12, color: "#ffffff" }}>Accredited LP</span>
                                        </label>

                                        <label style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", background: "#060608", border: "1px solid rgba(255,255,255,0.04)", borderRadius: 8, cursor: "pointer" }}>
                                            <input
                                                type="checkbox"
                                                checked={editForm.kyc_verified}
                                                onChange={(e) => setEditForm({ ...editForm, kyc_verified: e.target.checked })}
                                                style={{ accentColor: T.gold }}
                                            />
                                            <span style={{ fontSize: 12, color: "#ffffff" }}>KYC Verified</span>
                                        </label>

                                        <label style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", background: "#060608", border: "1px solid rgba(255,255,255,0.04)", borderRadius: 8, cursor: "pointer" }}>
                                            <input
                                                type="checkbox"
                                                checked={editForm.kyb_verified}
                                                onChange={(e) => setEditForm({ ...editForm, kyb_verified: e.target.checked })}
                                                style={{ accentColor: T.gold }}
                                            />
                                            <span style={{ fontSize: 12, color: "#ffffff" }}>KYB Verified</span>
                                        </label>

                                        <label style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", background: "#060608", border: "1px solid rgba(255,255,255,0.04)", borderRadius: 8, cursor: "pointer" }}>
                                            <input
                                                type="checkbox"
                                                checked={editForm.is_verified}
                                                onChange={(e) => setEditForm({ ...editForm, is_verified: e.target.checked })}
                                                style={{ accentColor: T.gold }}
                                            />
                                            <span style={{ fontSize: 12, color: "#ffffff" }}>Email Verified</span>
                                        </label>

                                        <label style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", background: "#060608", border: "1px solid rgba(255,255,255,0.04)", borderRadius: 8, cursor: "pointer" }}>
                                            <input
                                                type="checkbox"
                                                checked={editForm.is_pro}
                                                onChange={(e) => setEditForm({ ...editForm, is_pro: e.target.checked })}
                                                style={{ accentColor: T.gold }}
                                            />
                                            <span style={{ fontSize: 12, color: "#ffffff" }}>Pro Plan Subscription</span>
                                        </label>
                                    </div>

                                    <h3 style={{ fontFamily: "monospace", fontSize: 11, color: T.gold, textTransform: "uppercase", letterSpacing: "0.08em", margin: "12px 0 0 0", borderBottom: `1px solid rgba(255,255,255,0.04)`, paddingBottom: 6 }}>
                                        Financial / Plan Balances
                                    </h3>

                                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                                        <label style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                            <span style={{ fontFamily: "monospace", fontSize: 10, textTransform: "uppercase", color: T.textSub }}>Huddle Call Credits (Minutes)</span>
                                            <span style={{ fontSize: 10, fontFamily: "monospace", color: T.cyan }}>Defaults: Free user gets 10</span>
                                        </label>
                                        <div style={{ position: "relative" }}>
                                            <Coins size={13} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: T.textSub }} />
                                            <input
                                                type="number"
                                                step="0.1"
                                                required
                                                value={editForm.call_credits}
                                                onChange={(e) => setEditForm({ ...editForm, call_credits: parseFloat(e.target.value) || 0 })}
                                                style={{ width: "100%", padding: "10px 12px 10px 34px", background: "#060608", border: "1px solid rgba(255,255,255,0.06)", color: "#f0ede6", borderRadius: 8, outline: "none", fontSize: 13, fontFamily: "monospace" }}
                                            />
                                        </div>
                                    </div>

                                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                                        <label style={{ fontFamily: "monospace", fontSize: 10, textTransform: "uppercase", color: T.textSub }}>Dealroom Cash Balance (INR)</label>
                                        <div style={{ position: "relative" }}>
                                            <Landmark size={13} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: T.textSub }} />
                                            <input
                                                type="number"
                                                required
                                                value={editForm.cash_balance}
                                                onChange={(e) => setEditForm({ ...editForm, cash_balance: parseFloat(e.target.value) || 0 })}
                                                style={{ width: "100%", padding: "10px 12px 10px 34px", background: "#060608", border: "1px solid rgba(255,255,255,0.06)", color: "#f0ede6", borderRadius: 8, outline: "none", fontSize: 13, fontFamily: "monospace" }}
                                            />
                                        </div>
                                    </div>

                                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                                        <label style={{ fontFamily: "monospace", fontSize: 10, textTransform: "uppercase", color: T.textSub }}>Realized P&L (INR)</label>
                                        <div style={{ position: "relative" }}>
                                            <Landmark size={13} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: editForm.realized_pnl >= 0 ? T.emerald : T.rose }} />
                                            <input
                                                type="number"
                                                required
                                                value={editForm.realized_pnl}
                                                onChange={(e) => setEditForm({ ...editForm, realized_pnl: parseFloat(e.target.value) || 0 })}
                                                style={{ width: "100%", padding: "10px 12px 10px 34px", background: "#060608", border: "1px solid rgba(255,255,255,0.06)", color: editForm.realized_pnl >= 0 ? T.emerald : T.rose, borderRadius: 8, outline: "none", fontSize: 13, fontFamily: "monospace" }}
                                            />
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Tags Inspector (Read-only interests & looking for) */}
                            {((inspectingUser.interests && inspectingUser.interests.length > 0) || 
                              (inspectingUser.looking_for && inspectingUser.looking_for.length > 0)) && (
                                <div style={{ marginTop: 32, padding: "16px", background: "rgba(255,255,255,0.01)", border: "1px solid rgba(255,255,255,0.03)", borderRadius: 12 }}>
                                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
                                        {inspectingUser.interests && inspectingUser.interests.length > 0 && (
                                            <div>
                                                <h4 style={{ margin: "0 0 8px 0", fontSize: 11, fontFamily: "monospace", color: T.textSub, textTransform: "uppercase" }}>User Interests</h4>
                                                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                                                    {inspectingUser.interests.map((tag: string, i: number) => (
                                                        <span key={i} style={{ fontSize: 11, padding: "2px 8px", background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.05)", color: "#ffffff", borderRadius: 4 }}>
                                                            {tag}
                                                        </span>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                        {inspectingUser.looking_for && inspectingUser.looking_for.length > 0 && (
                                            <div>
                                                <h4 style={{ margin: "0 0 8px 0", fontSize: 11, fontFamily: "monospace", color: T.textSub, textTransform: "uppercase" }}>Looking For</h4>
                                                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                                                    {inspectingUser.looking_for.map((tag: string, i: number) => (
                                                        <span key={i} style={{ fontSize: 11, padding: "2px 8px", background: "rgba(245,197,99,0.05)", border: `1px solid rgba(245,197,99,0.1)`, color: T.gold, borderRadius: 4 }}>
                                                            {tag}
                                                        </span>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            )}

                            {/* Modal Footer / Save & Delete Actions */}
                            <div style={{
                                marginTop: 32,
                                paddingTop: 24,
                                borderTop: "1px solid rgba(255,255,255,0.06)",
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center"
                            }}>
                                <div>
                                    {!confirmDelete ? (
                                        <button
                                            type="button"
                                            onClick={() => setConfirmDelete(true)}
                                            style={{
                                                background: "rgba(239, 68, 68, 0.08)",
                                                border: "1px solid rgba(239, 68, 68, 0.2)",
                                                color: "#f87171",
                                                padding: "10px 18px",
                                                borderRadius: 10,
                                                fontSize: 12,
                                                fontFamily: "monospace",
                                                cursor: "pointer",
                                                display: "inline-flex",
                                                alignItems: "center",
                                                gap: 8,
                                                transition: "all 0.2s"
                                            }}
                                            className="hover:bg-red-500/20"
                                        >
                                            <Trash2 size={13} /> Deactivate / Delete Account
                                        </button>
                                    ) : (
                                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                            <span style={{ fontSize: 12, color: T.rose, fontFamily: "monospace", fontWeight: 700 }}>Are you absolutely sure?</span>
                                            <button
                                                type="button"
                                                onClick={handleDeleteUser}
                                                disabled={deleteLoading}
                                                style={{
                                                    background: T.rose,
                                                    border: "none",
                                                    color: "#000000",
                                                    padding: "8px 14px",
                                                    borderRadius: 8,
                                                    fontSize: 11,
                                                    fontWeight: 700,
                                                    fontFamily: "monospace",
                                                    cursor: "pointer"
                                                }}
                                            >
                                                {deleteLoading ? "Deleting..." : "Yes, Delete"}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setConfirmDelete(false)}
                                                style={{
                                                    background: "rgba(255,255,255,0.05)",
                                                    border: "1px solid rgba(255,255,255,0.06)",
                                                    color: "#ffffff",
                                                    padding: "8px 14px",
                                                    borderRadius: 8,
                                                    fontSize: 11,
                                                    cursor: "pointer"
                                                }}
                                            >
                                                Cancel
                                            </button>
                                        </div>
                                    )}
                                </div>

                                <div style={{ display: "flex", gap: 12 }}>
                                    <button
                                        type="button"
                                        onClick={() => setInspectingUser(null)}
                                        style={{
                                            background: "transparent",
                                            border: "1px solid rgba(255,255,255,0.06)",
                                            color: T.textSub,
                                            padding: "10px 20px",
                                            borderRadius: 10,
                                            fontSize: 12,
                                            fontFamily: "monospace",
                                            cursor: "pointer"
                                        }}
                                    >
                                        Cancel
                                    </button>
                                    <NeonButton
                                        type="submit"
                                        loading={saveLoading}
                                        size="sm"
                                    >
                                        Save Adjustments
                                    </NeonButton>
                                </div>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </AdminLayout>
    );
}

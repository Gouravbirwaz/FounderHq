"use client";
import React, { useState } from "react";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { GlassCard } from "@/components/ui/GlassCard";
import { Save, Shield, Database, RefreshCw, Radio, Settings } from "lucide-react";
import { toast } from "@/components/ui/Toast";

const T = {
    gold: "#f5c563",
    rose: "#f87171",
    emerald: "#4ade80",
    textSub: "#a09b90",
    border: "rgba(255,255,255,0.06)",
    surface: "#0f0f12"
};

export default function PlatformSettingsPage() {
    const [settings, setSettings] = useState({
        commissionRate: 2.5,
        kybRequired: true,
        maintenanceMode: false,
        paymentGraceDays: 7
    });
    const [saving, setSaving] = useState(false);

    const handleSave = () => {
        setSaving(true);
        setTimeout(() => {
            setSaving(false);
            toast("success", "Settings Saved", "Platform configuration has been updated successfully.");
        }, 1200);
    };

    return (
        <AdminLayout>
            <div style={{ maxWidth: 960, margin: "0 auto", display: "flex", flexDirection: "column", gap: 32 }}>
                
                {/* Page Header */}
                <div style={{ borderBottom: `1px solid ${T.border}`, paddingBottom: 20 }}>
                    <h1 style={{ fontFamily: "Outfit, sans-serif", fontSize: 28, fontWeight: 800, color: "#f0ede6", margin: 0 }}>
                        Platform Settings
                    </h1>
                    <p style={{ fontFamily: "monospace", fontSize: 10, color: T.textSub, marginTop: 8, letterSpacing: "0.06em" }}>
                        Global constants · Transaction parameters · Gateway control switches
                    </p>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1.5fr 1fr", gap: 24 }}>
                    
                    {/* Left Column: Form Settings */}
                    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                        <GlassCard glow="none">
                            <h2 style={{ fontSize: 13, fontFamily: "monospace", textTransform: "uppercase", letterSpacing: "0.1em", color: T.gold, marginBottom: 20, borderBottom: `1px solid ${T.border}`, paddingBottom: 8 }}>
                                § Transaction & Fee Settings
                            </h2>
                            
                            <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
                                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                                        <span style={{ fontSize: 10, fontFamily: "monospace", textTransform: "uppercase", color: T.textSub }}>Commission Rate (%)</span>
                                        <input
                                            type="number"
                                            value={settings.commissionRate}
                                            onChange={(e) => setSettings({ ...settings, commissionRate: parseFloat(e.target.value) })}
                                            step={0.1}
                                            style={{
                                                background: T.surface,
                                                border: "1px solid rgba(255,255,255,0.06)",
                                                color: "#f0ede6",
                                                padding: "10px",
                                                borderRadius: "6px",
                                                outline: "none"
                                            }}
                                        />
                                    </div>
                                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                                        <span style={{ fontSize: 10, fontFamily: "monospace", textTransform: "uppercase", color: T.textSub }}>Payment Grace Period (Days)</span>
                                        <input
                                            type="number"
                                            value={settings.paymentGraceDays}
                                            onChange={(e) => setSettings({ ...settings, paymentGraceDays: parseInt(e.target.value) })}
                                            style={{
                                                background: T.surface,
                                                border: "1px solid rgba(255,255,255,0.06)",
                                                color: "#f0ede6",
                                                padding: "10px",
                                                borderRadius: "6px",
                                                outline: "none"
                                            }}
                                        />
                                    </div>
                                </div>
                            </div>
                        </GlassCard>

                        <GlassCard glow="none">
                            <h2 style={{ fontSize: 13, fontFamily: "monospace", textTransform: "uppercase", letterSpacing: "0.1em", color: T.gold, marginBottom: 20, borderBottom: `1px solid ${T.border}`, paddingBottom: 8 }}>
                                § Gateway & Security Settings
                            </h2>
                            
                            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>


                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                    <div>
                                        <div style={{ fontWeight: 650, fontSize: 13, color: "#ffffff" }}>Mandatory KYB Verification</div>
                                        <div style={{ fontSize: 11, color: T.textSub }}>Requires company documents validation prior to funding room scheduling</div>
                                    </div>
                                    <input
                                        type="checkbox"
                                        checked={settings.kybRequired}
                                        onChange={(e) => setSettings({ ...settings, kybRequired: e.target.checked })}
                                        style={{ width: 18, height: 18, cursor: "pointer", accentColor: T.gold }}
                                    />
                                </div>

                                <div style={{ height: 1, backgroundColor: T.border }} />

                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                    <div>
                                        <div style={{ fontWeight: 650, fontSize: 13, color: "#ef4444" }}>Global Maintenance Mode</div>
                                        <div style={{ fontSize: 11, color: T.textSub }}>Restricts standard workspace actions for non-admin accounts</div>
                                    </div>
                                    <input
                                        type="checkbox"
                                        checked={settings.maintenanceMode}
                                        onChange={(e) => setSettings({ ...settings, maintenanceMode: e.target.checked })}
                                        style={{ width: 18, height: 18, cursor: "pointer", accentColor: "#ef4444" }}
                                    />
                                </div>
                            </div>
                        </GlassCard>

                        <button
                            onClick={handleSave}
                            disabled={saving}
                            style={{
                                background: "linear-gradient(135deg, #f5c563 0%, #d4a84b 100%)",
                                color: "#08080a",
                                border: "none",
                                borderRadius: "8px",
                                padding: "12px 24px",
                                fontSize: 12,
                                fontWeight: 700,
                                fontFamily: "monospace",
                                textTransform: "uppercase",
                                cursor: saving ? "not-allowed" : "pointer",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                gap: 8,
                                alignSelf: "flex-end",
                                opacity: saving ? 0.7 : 1
                            }}
                        >
                            {saving ? "Saving Configuration..." : "Save Settings"}
                        </button>
                    </div>

                    {/* Right Column: Platform Status / Info */}
                    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                        <GlassCard glow="none">
                            <h3 style={{ fontSize: 12, fontFamily: "monospace", textTransform: "uppercase", color: T.textSub, marginBottom: 16 }}>
                                Database telemetry
                            </h3>
                            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                                    <span style={{ color: T.textSub }}>Core Service DB</span>
                                    <span style={{ color: T.emerald, fontWeight: 600, display: "flex", alignItems: "center", gap: 4 }}>
                                        <Database size={12} /> Connected
                                    </span>
                                </div>
                                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                                    <span style={{ color: T.textSub }}>Notification Store</span>
                                    <span style={{ color: T.emerald, fontWeight: 600, display: "flex", alignItems: "center", gap: 4 }}>
                                        <Database size={12} /> Connected
                                    </span>
                                </div>
                                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                                    <span style={{ color: T.textSub }}>Redis Cache</span>
                                    <span style={{ color: T.emerald, fontWeight: 600, display: "flex", alignItems: "center", gap: 4 }}>
                                        <Database size={12} /> Connected
                                    </span>
                                </div>
                            </div>
                        </GlassCard>

                        <GlassCard glow="none">
                            <h3 style={{ fontSize: 12, fontFamily: "monospace", textTransform: "uppercase", color: T.textSub, marginBottom: 16 }}>
                                Microservices Status
                            </h3>
                            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                                    <span style={{ color: T.textSub }}>core-service</span>
                                    <span style={{ color: T.emerald, fontWeight: 600, display: "flex", alignItems: "center", gap: 4 }}>
                                        <Radio size={12} /> Live (8001)
                                    </span>
                                </div>
                                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                                    <span style={{ color: T.textSub }}>notification-service</span>
                                    <span style={{ color: T.emerald, fontWeight: 600, display: "flex", alignItems: "center", gap: 4 }}>
                                        <Radio size={12} /> Live (8002)
                                    </span>
                                </div>
                                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                                    <span style={{ color: T.textSub }}>huddle-backend</span>
                                    <span style={{ color: T.emerald, fontWeight: 600, display: "flex", alignItems: "center", gap: 4 }}>
                                        <Radio size={12} /> Live (5001)
                                    </span>
                                </div>
                                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                                    <span style={{ color: T.textSub }}>fundraise-ws</span>
                                    <span style={{ color: T.emerald, fontWeight: 600, display: "flex", alignItems: "center", gap: 4 }}>
                                        <Radio size={12} /> Live (5002)
                                    </span>
                                </div>
                            </div>
                        </GlassCard>
                    </div>

                </div>

            </div>
        </AdminLayout>
    );
}

"use client";
import React, { useEffect, useState } from "react";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { GlassCard } from "@/components/ui/GlassCard";
import { Database, RefreshCw, Radio, Save } from "lucide-react";
import { toast } from "@/components/ui/Toast";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";

const T = {
    gold: "#f5c563",
    goldDim: "#d4a84b",
    rose: "#f87171",
    emerald: "#4ade80",
    amber: "#fbbf24",
    text: "#f0ede6",
    textSub: "#a09b90",
    textFaint: "#6e6a62",
    border: "rgba(255,255,255,0.06)",
    surface: "#0f0f12",
};

export default function PlatformSettingsPage() {
    const { user } = useAuth();
    const [settings, setSettings] = useState({
        commission_rate: 2.5,
        kyb_required: true,
        maintenance_mode: false,
        payment_grace_days: 7,
        max_deal_room_window_days: 60,
        league_enabled_override: true,
        updated_at: "",
        updated_by: "",
    });
    const [health, setHealth] = useState<{ datastores: any[]; microservices: any[]; checked_at?: string }>({
        datastores: [],
        microservices: [],
    });
    const [loadingSettings, setLoadingSettings] = useState(true);
    const [probing, setProbing] = useState(true);
    const [saving, setSaving] = useState(false);

    const loadSettings = async () => {
        setLoadingSettings(true);
        try {
            const data = await apiFetch("/admin/settings");
            if (data) setSettings((prev) => ({ ...prev, ...data }));
        } catch (err: any) {
            toast("error", "Load Failed", err.message || "Could not load platform settings.");
        } finally {
            setLoadingSettings(false);
        }
    };

    const probeInfra = async () => {
        setProbing(true);
        try {
            const data = await apiFetch("/admin/health-matrix");
            setHealth({
                datastores: Array.isArray(data?.datastores) ? data.datastores : [],
                microservices: Array.isArray(data?.microservices) ? data.microservices : [],
                checked_at: data?.checked_at,
            });
        } catch (err: any) {
            toast("error", "Probe Failed", err.message || "Could not probe backend infrastructure.");
        } finally {
            setProbing(false);
        }
    };

    useEffect(() => {
        if (user && user.role === "admin") {
            loadSettings();
            probeInfra();
        }
    }, [user]);

    const handleSave = async () => {
        setSaving(true);
        try {
            const saved = await apiFetch("/admin/settings", {
                method: "PUT",
                body: JSON.stringify({
                    commission_rate: Number(settings.commission_rate) || 0,
                    kyb_required: Boolean(settings.kyb_required),
                    maintenance_mode: Boolean(settings.maintenance_mode),
                    payment_grace_days: Math.max(1, parseInt(String(settings.payment_grace_days), 10) || 7),
                    max_deal_room_window_days: Math.max(1, parseInt(String(settings.max_deal_room_window_days), 10) || 60),
                    league_enabled_override: Boolean(settings.league_enabled_override),
                }),
            });
            setSettings((prev) => ({ ...prev, ...saved }));
            toast("success", "Settings Persisted", "Platform configuration saved to MongoDB.");
        } catch (err: any) {
            toast("error", "Save Failed", err.message || "Could not persist settings.");
        } finally {
            setSaving(false);
        }
    };

    return (
        <AdminLayout>
            <div style={{ maxWidth: 1040, margin: "0 auto", display: "flex", flexDirection: "column", gap: 28 }}>

                <div style={{ borderBottom: `1px solid ${T.border}`, paddingBottom: 20, display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 12 }}>
                    <div>
                        <div style={{ fontFamily: "monospace", fontSize: 10, color: T.goldDim, letterSpacing: "0.14em", textTransform: "uppercase", marginBottom: 6 }}>
                            FounderHQ · Configuration
                        </div>
                        <h1 style={{ fontFamily: "Georgia, serif", fontSize: 28, fontWeight: 700, color: T.text, margin: 0 }}>
                            Platform Settings &amp; Infrastructure Probes
                        </h1>
                        <p style={{ fontFamily: "monospace", fontSize: 10, color: T.textSub, marginTop: 8, letterSpacing: "0.06em" }}>
                            Persisted governance parameters · Live datastore &amp; microservice health matrix
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={probeInfra}
                        disabled={probing}
                        style={{
                            padding: "8px 14px", background: T.surface, border: `1px solid ${T.border}`,
                            color: T.gold, fontFamily: "monospace", fontSize: 10, fontWeight: 700,
                            textTransform: "uppercase", cursor: "pointer", display: "flex", alignItems: "center", gap: 6,
                        }}
                    >
                        <RefreshCw size={12} /> {probing ? "Probing…" : "Re-probe Services"}
                    </button>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1.45fr 1fr", gap: 24 }}>

                    {/* Left Column: Persisted Form Settings */}
                    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                        <GlassCard glow="none">
                            <h2 style={{ fontSize: 12, fontFamily: "monospace", textTransform: "uppercase", letterSpacing: "0.1em", color: T.gold, marginBottom: 18, borderBottom: `1px solid ${T.border}`, paddingBottom: 8 }}>
                                § Transaction, Escrow &amp; Timebox Rules
                            </h2>

                            {loadingSettings ? (
                                <div style={{ fontFamily: "monospace", fontSize: 11, color: T.textFaint, padding: "20px 0" }}>Loading saved settings…</div>
                            ) : (
                                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 14 }}>
                                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                                        <span style={{ fontSize: 10, fontFamily: "monospace", textTransform: "uppercase", color: T.textSub }}>Commission Rate (%)</span>
                                        <input
                                            type="number"
                                            step={0.1}
                                            value={settings.commission_rate}
                                            onChange={(e) => setSettings({ ...settings, commission_rate: parseFloat(e.target.value) || 0 })}
                                            style={{ background: T.surface, border: `1px solid ${T.border}`, color: T.text, padding: "10px", fontFamily: "monospace", outline: "none" }}
                                        />
                                    </div>
                                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                                        <span style={{ fontSize: 10, fontFamily: "monospace", textTransform: "uppercase", color: T.textSub }}>Reservation Hold (Days)</span>
                                        <input
                                            type="number"
                                            value={settings.payment_grace_days}
                                            onChange={(e) => setSettings({ ...settings, payment_grace_days: parseInt(e.target.value, 10) || 1 })}
                                            style={{ background: T.surface, border: `1px solid ${T.border}`, color: T.text, padding: "10px", fontFamily: "monospace", outline: "none" }}
                                        />
                                    </div>
                                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                                        <span style={{ fontSize: 10, fontFamily: "monospace", textTransform: "uppercase", color: T.textSub }}>Max Round Window (Days)</span>
                                        <input
                                            type="number"
                                            value={settings.max_deal_room_window_days}
                                            onChange={(e) => setSettings({ ...settings, max_deal_room_window_days: parseInt(e.target.value, 10) || 1 })}
                                            style={{ background: T.surface, border: `1px solid ${T.border}`, color: T.text, padding: "10px", fontFamily: "monospace", outline: "none" }}
                                        />
                                    </div>
                                </div>
                            )}
                        </GlassCard>

                        <GlassCard glow="none">
                            <h2 style={{ fontSize: 12, fontFamily: "monospace", textTransform: "uppercase", letterSpacing: "0.1em", color: T.gold, marginBottom: 18, borderBottom: `1px solid ${T.border}`, paddingBottom: 8 }}>
                                § Compliance &amp; Platform Switches
                            </h2>

                            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
                                    <div>
                                        <div style={{ fontWeight: 650, fontSize: 13, color: "#ffffff" }}>Mandatory Company KYB Gate</div>
                                        <div style={{ fontSize: 11, color: T.textSub }}>Requires verified statutory registration prior to round/pitch approval</div>
                                    </div>
                                    <input
                                        type="checkbox"
                                        checked={settings.kyb_required}
                                        onChange={(e) => setSettings({ ...settings, kyb_required: e.target.checked })}
                                        style={{ width: 18, height: 18, cursor: "pointer", accentColor: T.gold }}
                                    />
                                </div>

                                <div style={{ height: 1, backgroundColor: T.border }} />

                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
                                    <div>
                                        <div style={{ fontWeight: 650, fontSize: 13, color: "#ffffff" }}>Startup Support Arena Active</div>
                                        <div style={{ fontSize: 11, color: T.textSub }}>Controls Support Arena market visibility across web and mobile</div>
                                    </div>
                                    <input
                                        type="checkbox"
                                        checked={settings.league_enabled_override}
                                        onChange={(e) => setSettings({ ...settings, league_enabled_override: e.target.checked })}
                                        style={{ width: 18, height: 18, cursor: "pointer", accentColor: T.gold }}
                                    />
                                </div>

                                <div style={{ height: 1, backgroundColor: T.border }} />

                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
                                    <div>
                                        <div style={{ fontWeight: 650, fontSize: 13, color: T.rose }}>Global Maintenance Mode</div>
                                        <div style={{ fontSize: 11, color: T.textSub }}>Flags maintenance mode in platform configuration</div>
                                    </div>
                                    <input
                                        type="checkbox"
                                        checked={settings.maintenance_mode}
                                        onChange={(e) => setSettings({ ...settings, maintenance_mode: e.target.checked })}
                                        style={{ width: 18, height: 18, cursor: "pointer", accentColor: T.rose }}
                                    />
                                </div>
                            </div>
                        </GlassCard>

                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
                            <span style={{ fontFamily: "monospace", fontSize: 10, color: T.textFaint }}>
                                {settings.updated_at ? `Last saved ${new Date(settings.updated_at).toLocaleString("en-IN")}${settings.updated_by ? ` by ${settings.updated_by}` : ""}` : "Ready to persist"}
                            </span>
                            <button
                                type="button"
                                onClick={handleSave}
                                disabled={saving || loadingSettings}
                                style={{
                                    background: "linear-gradient(135deg, #f5c563 0%, #d4a84b 100%)",
                                    color: "#08080a",
                                    border: "none",
                                    padding: "11px 22px",
                                    fontSize: 11,
                                    fontWeight: 700,
                                    fontFamily: "monospace",
                                    textTransform: "uppercase",
                                    cursor: saving ? "not-allowed" : "pointer",
                                    display: "flex",
                                    alignItems: "center",
                                    gap: 8,
                                    opacity: saving ? 0.7 : 1,
                                }}
                            >
                                <Save size={13} /> {saving ? "Saving..." : "Save Configuration"}
                            </button>
                        </div>
                    </div>

                    {/* Right Column: Live Probed Infrastructure */}
                    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                        <GlassCard glow="none">
                            <h3 style={{ fontSize: 11, fontFamily: "monospace", textTransform: "uppercase", color: T.textSub, marginBottom: 14 }}>
                                Datastores &amp; Brokers
                            </h3>
                            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                                {health.datastores.length === 0 ? (
                                    <div style={{ fontFamily: "monospace", fontSize: 11, color: T.textFaint }}>
                                        {probing ? "Pinging stores…" : "No probe results."}
                                    </div>
                                ) : (
                                    health.datastores.map((item) => {
                                        const ok = item.status === "online";
                                        return (
                                            <div key={item.name} style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                                                <div>
                                                    <div style={{ fontSize: 12, color: T.text, fontWeight: 600 }}>{item.name}</div>
                                                    <div style={{ fontSize: 9, fontFamily: "monospace", color: T.textFaint }}>{item.detail}</div>
                                                </div>
                                                <span style={{ color: ok ? T.emerald : T.rose, fontFamily: "monospace", fontSize: 10, fontWeight: 700, display: "flex", alignItems: "center", gap: 4, whiteSpace: "nowrap" }}>
                                                    <Database size={11} /> {ok ? `ONLINE (${item.latency_ms ?? 0}ms)` : "OFFLINE"}
                                                </span>
                                            </div>
                                        );
                                    })
                                )}
                            </div>
                        </GlassCard>

                        <GlassCard glow="none">
                            <h3 style={{ fontSize: 11, fontFamily: "monospace", textTransform: "uppercase", color: T.textSub, marginBottom: 14 }}>
                                Live Microservices
                            </h3>
                            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                                {health.microservices.length === 0 ? (
                                    <div style={{ fontFamily: "monospace", fontSize: 11, color: T.textFaint }}>
                                        {probing ? "Probing services…" : "No service probes yet."}
                                    </div>
                                ) : (
                                    health.microservices.map((svc) => {
                                        const ok = svc.status === "online";
                                        return (
                                            <div key={svc.name} style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                                                <div>
                                                    <div style={{ fontSize: 12, color: T.text, fontWeight: 600 }}>{svc.name}</div>
                                                    <div style={{ fontSize: 9, fontFamily: "monospace", color: T.textFaint, wordBreak: "break-all" }}>{svc.detail}</div>
                                                </div>
                                                <span style={{ color: ok ? T.emerald : T.rose, fontFamily: "monospace", fontSize: 10, fontWeight: 700, display: "flex", alignItems: "center", gap: 4, whiteSpace: "nowrap" }}>
                                                    <Radio size={11} /> {ok ? `${svc.latency_ms ?? 0}ms` : "DOWN"}
                                                </span>
                                            </div>
                                        );
                                    })
                                )}
                            </div>
                        </GlassCard>
                    </div>

                </div>
            </div>
        </AdminLayout>
    );
}

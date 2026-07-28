"use client";
import React, { useState, useEffect, createContext, useContext } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";

type ToastType = "success" | "error" | "info";

interface Toast {
    id: number;
    type: ToastType;
    title: string;
    message: string;
}

let toastSubscriber: ((type: ToastType, title: string, message: string) => void) | null = null;

export const toast = (type: ToastType, title: string, message: string) => {
    if (toastSubscriber) {
        toastSubscriber(type, title, message);
    }
};

export function ToastProvider() {
    const [toasts, setToasts] = useState<Toast[]>([]);

    useEffect(() => {
        toastSubscriber = (type, title, message) => {
            const id = Date.now();
            setToasts(prev => [...prev, { id, type, title, message }]);
            setTimeout(() => {
                setToasts(prev => prev.filter(t => t.id !== id));
            }, 4000);
        };
        return () => { toastSubscriber = null; };
    }, []);

    const removeToast = (id: number) => {
        setToasts(prev => prev.filter(t => t.id !== id));
    };

    return (
        <div style={{ position: "fixed", top: 24, right: 24, zIndex: 9999, display: "flex", flexDirection: "column", gap: 12 }}>
            <AnimatePresence>
                {toasts.map(t => (
                    <motion.div
                        key={t.id}
                        initial={{ opacity: 0, x: 20, scale: 0.9 }}
                        animate={{ opacity: 1, x: 0, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.9 }}
                        style={{
                            minWidth: 320,
                            padding: "16px",
                            borderRadius: "var(--radius-lg)",
                            background: "var(--card-bg)",
                            backdropFilter: "blur(28px) saturate(140%)",
                            border: `1px solid ${t.type === "success" ? "rgba(110,156,122,0.35)" : t.type === "error" ? "rgba(198,111,115,0.35)" : "rgba(212,178,122,0.35)"}`,
                            boxShadow: "0 12px 40px rgba(0,0,0,0.08)",
                            display: "flex",
                            gap: 12,
                        }}
                    >
                        <div style={{ color: t.type === "success" ? "var(--accent-emerald)" : t.type === "error" ? "var(--accent-rose)" : "var(--accent-violet)" }}>
                            {t.type === "success" && <CheckCircle2 size={18} />}
                            {t.type === "error" && <AlertCircle size={18} />}
                            {t.type === "info" && <Info size={18} />}
                        </div>
                        <div style={{ flex: 1 }}>
                            <h4 style={{ margin: 0, fontSize: 12, fontWeight: 700, color: "var(--text-primary)", textTransform: "uppercase", letterSpacing: "0.08em" }}>{t.title}</h4>
                            <p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--text-secondary)", fontWeight: 500 }}>{t.message}</p>
                        </div>
                        <button onClick={() => removeToast(t.id)} style={{ background: "none", border: "none", color: "var(--text-tertiary)", cursor: "pointer", padding: 0, opacity: 0.7 }}>
                            <X size={14} />
                        </button>
                    </motion.div>
                ))}
            </AnimatePresence>
        </div>
    );
}

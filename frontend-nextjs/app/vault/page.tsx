"use client";
import React from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Shield } from "lucide-react";

export default function VaultPage() {
    return (
        <DashboardLayout>
            <div style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                minHeight: "60vh",
                textAlign: "center",
                padding: "24px",
                color: "#F0EDE6"
            }}>
                <div style={{
                    background: "rgba(239, 68, 68, 0.08)",
                    border: "1px solid rgba(239, 68, 68, 0.2)",
                    padding: "40px",
                    borderRadius: "0px",
                    maxWidth: "500px"
                }}>
                    <Shield size={48} className="text-red-500 mx-auto mb-4" />
                    <h1 style={{
                        fontSize: "20px",
                        fontWeight: 700,
                        textTransform: "uppercase",
                        letterSpacing: "0.08em",
                        marginBottom: "12px",
                        fontFamily: "'DM Mono', monospace"
                    }}>
                        Cash Vault Deprecated
                    </h1>
                    <p style={{
                        fontSize: "13px",
                        color: "#8A8F9E",
                        lineHeight: 1.6,
                        marginBottom: "24px"
                    }}>
                        To comply with platform guidelines, the Ecosystem Vault (balance holding wallet) feature has been retired. All payments are now processed directly using Razorpay web checkout or mobile UPI intents.
                    </p>
                </div>
            </div>
        </DashboardLayout>
    );
}

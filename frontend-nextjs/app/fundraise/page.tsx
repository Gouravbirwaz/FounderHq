"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { DashboardLayout } from "@/components/layout/DashboardLayout";

export default function LegacyFundraiseRedirectPage() {
    const router = useRouter();

    useEffect(() => {
        router.replace("/funding?view=pitches");
    }, [router]);

    return (
        <DashboardLayout>
            <div style={{ padding: "64px 24px", textAlign: "center", fontFamily: "'DM Mono', monospace", fontSize: 11, opacity: 0.7 }}>
                REDIRECTING TO FUNDING SECTION · LIVE PITCH SESSIONS...
            </div>
        </DashboardLayout>
    );
}

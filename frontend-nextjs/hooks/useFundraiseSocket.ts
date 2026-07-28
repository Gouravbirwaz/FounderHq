"use client";

import { useEffect, useState, useRef } from "react";
import { io, Socket } from "socket.io-client";

export interface PledgeEventData {
    pledge_id: string;
    investor_name: string;
    amount: number;
    total_pledged: number;
    investor_count: number;
    soft_cap: number;
    hard_cap: number;
    progress_pct: number;
}

export interface PledgeCancelledData {
    pledge_id: string;
    amount: number;
    total_pledged: number;
    investor_count: number;
}

export interface SessionStatusData {
    status: string;
    total_raised?: number;
    investor_count?: number;
}

export function useFundraiseSocket(sessionId: string | null) {
    const [connected, setConnected] = useState(false);
    const [investorCount, setInvestorCount] = useState(0);
    const [pledges, setPledges] = useState<any[]>([]);
    const [totalPledged, setTotalPledged] = useState(0);
    const [sessionStatus, setSessionStatus] = useState<string | null>(null);
    const socketRef = useRef<Socket | null>(null);

    useEffect(() => {
        if (!sessionId) return;

        // Resolve WS URL dynamically
        const apiUrl = process.env.NEXT_PUBLIC_API_URL || "";
        let wsUrl = "http://localhost:5002";
        if (typeof window !== "undefined") {
            const host = window.location.hostname;
            const protocol = window.location.protocol;
            
            if (apiUrl && !apiUrl.startsWith("/")) {
                try {
                    const apiHost = new URL(apiUrl).host;
                    wsUrl = `${protocol}//${apiHost}/fundraise-ws`;
                } catch {
                    wsUrl = `${protocol}//${window.location.host}/fundraise-ws`;
                }
            } else if (apiUrl.startsWith("/")) {
                wsUrl = `${protocol}//${window.location.host}${apiUrl}/fundraise-ws`;
            } else {
                if (host === "localhost" || host === "127.0.0.1") {
                    wsUrl = `${protocol}//${host}:5002`;
                } else {
                    wsUrl = `${protocol}//${window.location.host}/fundraise-ws`;
                }
            }
        }

        const token = localStorage.getItem("auth_token");
        if (!token) return;

        // Connect using socket.io-client
        const socket = io(wsUrl, {
            auth: { token },
            transports: ["websocket", "polling"],
        });
        socketRef.current = socket;

        socket.on("connect", () => {
            setConnected(true);
            console.log("Connected to Fundraise WebSocket service");
            socket.emit("join-session", { sessionId });
        });

        socket.on("disconnect", () => {
            setConnected(false);
            console.log("Disconnected from Fundraise WebSocket service");
        });

        socket.on("room-state", (state: { sessionId: string; investorCount: number }) => {
            setInvestorCount(state.investorCount);
        });

        socket.on("investor-count", (data: { count: number }) => {
            setInvestorCount(data.count);
        });

        socket.on("pledge-created", (data: PledgeEventData) => {
            setTotalPledged(data.total_pledged);
            setInvestorCount(data.investor_count);
            setPledges((prev) => [
                {
                    id: data.pledge_id,
                    user_name: data.investor_name,
                    amount: data.amount,
                    created_at: new Date().toISOString(),
                },
                ...prev,
            ]);
        });

        socket.on("pledge-cancelled", (data: PledgeCancelledData) => {
            setTotalPledged(data.total_pledged);
            setInvestorCount(data.investor_count);
            setPledges((prev) => prev.filter((p) => p.id !== data.pledge_id));
        });

        socket.on("session-status", (data: SessionStatusData) => {
            setSessionStatus(data.status);
            if (data.total_raised !== undefined) {
                setTotalPledged(data.total_raised);
            }
            if (data.investor_count !== undefined) {
                setInvestorCount(data.investor_count);
            }
        });

        return () => {
            if (socket) {
                socket.emit("leave-session", { sessionId });
                socket.disconnect();
            }
        };
    }, [sessionId]);

    const triggerPledgeSim = (pledge: any) => {
        // Local simulation fallback if WebSocket isn't live
        setPledges((prev) => [pledge, ...prev]);
        setTotalPledged((prev) => prev + pledge.amount);
        setInvestorCount((prev) => prev + 1);
    };

    return {
        connected,
        investorCount,
        pledges,
        totalPledged,
        sessionStatus,
        triggerPledgeSim,
        setPledges,
        setTotalPledged,
        setSessionStatus,
    };
}

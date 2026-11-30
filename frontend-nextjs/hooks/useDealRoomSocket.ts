"use client";

import { useEffect, useRef, useState } from "react";

export interface DealRoomWsEvent {
    event: string;
    campaign_id?: string;
    active_viewers?: number;
    timestamp?: string;
    payload?: any;
}

function buildDealRoomWsUrl(campaignId: string, token: string): string {
    const apiBase = process.env.NEXT_PUBLIC_API_URL || "";
    const qs = `?token=${encodeURIComponent(token)}`;
    if (apiBase && /^https?:\/\//i.test(apiBase)) {
        return `${apiBase.replace(/^http/i, "ws").replace(/\/+$/, "")}/ws/deal-room/${campaignId}${qs}`;
    }
    if (typeof window !== "undefined") {
        const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
        const host = window.location.hostname;
        if (host === "localhost" || host === "127.0.0.1") {
            return `${proto}//127.0.0.1:8000/ws/deal-room/${campaignId}${qs}`;
        }
        return `${proto}//${window.location.host}/server/ws/deal-room/${campaignId}${qs}`;
    }
    return `ws://127.0.0.1:8000/ws/deal-room/${campaignId}${qs}`;
}

export function useDealRoomSocket(
    campaignId: string | null,
    enabled: boolean,
    onEvent?: (evt: DealRoomWsEvent) => void
) {
    const [wsConnected, setWsConnected] = useState(false);
    const [activeViewers, setActiveViewers] = useState(1);
    const onEventRef = useRef(onEvent);
    onEventRef.current = onEvent;

    useEffect(() => {
        if (!campaignId || !enabled || typeof window === "undefined") {
            return;
        }
        const token = localStorage.getItem("auth_token");
        if (!token) return;

        let cancelled = false;
        let ws: WebSocket | null = null;
        let retryTimer: ReturnType<typeof setTimeout> | null = null;
        let pingTimer: ReturnType<typeof setInterval> | null = null;
        let attempt = 0;

        const connect = () => {
            if (cancelled) return;
            const url = buildDealRoomWsUrl(campaignId, token);
            ws = new WebSocket(url);

            ws.onopen = () => {
                if (cancelled) return;
                attempt = 0;
                setWsConnected(true);
                if (pingTimer) clearInterval(pingTimer);
                pingTimer = setInterval(() => {
                    if (ws && ws.readyState === WebSocket.OPEN) {
                        ws.send("ping");
                    }
                }, 25000);
            };

            ws.onmessage = (msg) => {
                if (cancelled) return;
                try {
                    const data: DealRoomWsEvent = JSON.parse(msg.data);
                    if (typeof data.active_viewers === "number") {
                        setActiveViewers(Math.max(1, data.active_viewers));
                    }
                    if (data.event && data.event !== "pong") {
                        onEventRef.current?.(data);
                    }
                } catch {
                    /* ignore non-JSON frames */
                }
            };

            ws.onclose = () => {
                if (pingTimer) {
                    clearInterval(pingTimer);
                    pingTimer = null;
                }
                if (cancelled) return;
                setWsConnected(false);
                attempt += 1;
                const delay = Math.min(15000, 1000 * Math.pow(2, Math.min(attempt, 4)));
                retryTimer = setTimeout(connect, delay);
            };

            ws.onerror = () => {
                ws?.close();
            };
        };

        connect();

        return () => {
            cancelled = true;
            if (pingTimer) clearInterval(pingTimer);
            if (retryTimer) clearTimeout(retryTimer);
            ws?.close();
            setWsConnected(false);
        };
    }, [campaignId, enabled]);

    return { wsConnected, activeViewers };
}

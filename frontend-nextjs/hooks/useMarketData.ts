"use client";
import { useState, useEffect, useRef, useCallback } from "react";
import { apiFetch } from "@/lib/api";

export interface Stock {
    ticker: string;
    price: number;
    change_pct: number;
    direction: "up" | "down";
}

const BASE_INTERVAL = 10_000;   // 10s when connected
const MAX_INTERVAL  = 60_000;   // 60s max backoff when disconnected

export function useMarketData() {
    const [stocks, setStocks] = useState<Stock[]>([]);
    const [connected, setConnected] = useState(false);
    const failCountRef = useRef(0);
    const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const fetchStocks = useCallback(async () => {
        try {
            const data = await apiFetch("/market/stocks");
            const mapped = data.map((s: any) => ({
                ticker: s.ticker,
                price: s.price,
                change_pct: s.change_pct,
                direction: s.direction,
            }));
            setStocks(mapped);
            setConnected(true);
            failCountRef.current = 0;
            // Schedule next poll at normal interval
            timerRef.current = setTimeout(fetchStocks, BASE_INTERVAL);
        } catch (err) {
            failCountRef.current += 1;
            setConnected(false);
            // Only log on the first failure to avoid console spam
            if (failCountRef.current === 1) {
                console.warn("useMarketData: backend unreachable, retrying with backoff…", err);
            }
            // Exponential backoff: 10s → 20s → 40s → 60s (capped)
            const backoff = Math.min(BASE_INTERVAL * 2 ** (failCountRef.current - 1), MAX_INTERVAL);
            timerRef.current = setTimeout(fetchStocks, backoff);
        }
    }, []);

    useEffect(() => {
        fetchStocks();
        return () => {
            if (timerRef.current) clearTimeout(timerRef.current);
        };
    }, [fetchStocks]);

    return { stocks, connected };
}

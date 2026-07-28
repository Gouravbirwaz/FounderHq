"use client";
import { useState, useEffect } from "react";
import { apiFetch } from "@/lib/api";

export interface Stock {
    ticker: string;
    price: number;
    change_pct: number;
    direction: "up" | "down";
}

export function useMarketData() {
    const [stocks, setStocks] = useState<Stock[]>([]);
    const [connected, setConnected] = useState(false);

    useEffect(() => {
        const fetchStocks = async () => {
            try {
                const data = await apiFetch("/market/stocks");
                const mapped = data.map((s: any) => ({
                    ticker: s.ticker,
                    price: s.price,
                    change_pct: s.change_pct,
                    direction: s.direction
                }));
                setStocks(mapped);
                setConnected(true);
            } catch (err) {
                console.error("useMarketData fetch failed:", err);
            }
        };

        fetchStocks();
        const interval = setInterval(fetchStocks, 10000);
        return () => clearInterval(interval);
    }, []);

    return { stocks, connected };
}

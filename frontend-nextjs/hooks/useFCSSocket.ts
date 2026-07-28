"use client";
import { useState, useEffect, useRef, useMemo } from "react";

export interface SymbolDef {
    symbol: string;
    displayName: string;
    exchange: string;
}

export interface PriceData {
    symbol: string;
    price: number;
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
    change: number;
    changePct: number;
    direction: "up" | "down" | "flat";
    name: string;
    category: string;
    lastUpdate: number;
    history: number[];
}

export const SECTORS = [
    {
        label: "Materials",
        color: "#cca43b", // Champaign Gold
        symbols: [
            { symbol: "XAU", displayName: "Gold", exchange: "METAL" },
            { symbol: "XAG", displayName: "Silver", exchange: "METAL" },
            { symbol: "XPT", displayName: "Platinum", exchange: "METAL" },
            { symbol: "XPD", displayName: "Palladium", exchange: "METAL" }
        ]
    },
    {
        label: "Stocks",
        color: "#b58d53", // Antique Brass
        symbols: [
            { symbol: "AAPL", displayName: "Apple", exchange: "NASDAQ" },
            { symbol: "MSFT", displayName: "Microsoft", exchange: "NASDAQ" },
            { symbol: "NVDA", displayName: "Nvidia", exchange: "NASDAQ" },
            { symbol: "TSLA", displayName: "Tesla", exchange: "NASDAQ" },
            { symbol: "GOOGL", displayName: "Alphabet", exchange: "NASDAQ" },
            { symbol: "AMZN", displayName: "Amazon", exchange: "NASDAQ" },
            { symbol: "META", displayName: "Meta", exchange: "NASDAQ" }
        ]
    },
    {
        label: "Forex",
        color: "#dfc19a", // Soft light Gold
        symbols: [
            { symbol: "OANDA:EUR_USD", displayName: "EUR/USD", exchange: "FX" },
            { symbol: "OANDA:GBP_USD", displayName: "GBP/USD", exchange: "FX" },
            { symbol: "OANDA:USD_JPY", displayName: "USD/JPY", exchange: "FX" },
            { symbol: "OANDA:USD_INR", displayName: "USD/INR", exchange: "FX" }
        ]
    },
    {
        label: "Crypto",
        color: "#5c8f6e", // Muted Sage
        symbols: [
            { symbol: "BINANCE:BTCUSDT", displayName: "Bitcoin", exchange: "CRYPTO" },
            { symbol: "BINANCE:ETHUSDT", displayName: "Ethereum", exchange: "CRYPTO" },
            { symbol: "BINANCE:SOLUSDT", displayName: "Solana", exchange: "CRYPTO" },
            { symbol: "BINANCE:DOGEUSDT", displayName: "Dogecoin", exchange: "CRYPTO" }
        ]
    },
    {
        label: "Indices",
        color: "#a93f44", // Crimson Burgundy
        symbols: [
            { symbol: "SPY", displayName: "S&P 500 ETF", exchange: "NYSE" },
            { symbol: "QQQ", displayName: "Nasdaq ETF", exchange: "NASDAQ" },
            { symbol: "DIA", displayName: "Dow Jones ETF", exchange: "NYSE" }
        ]
    }
];

const ALL_SYMBOLS = SECTORS.flatMap(s => s.symbols);

const getInitialPricesState = (): Record<string, PriceData> => {
    const state: Record<string, PriceData> = {};
    const now = Date.now();
    
    // Default initial mock parameters for smooth UI loading before websocket connection
    const bases: Record<string, number> = {
        "XAU": 2350.0, "XAG": 29.80, "XPT": 960.0, "XPD": 920.0,
        "AAPL": 182.50, "MSFT": 415.60, "NVDA": 875.00, "TSLA": 175.20, "GOOGL": 152.30, "AMZN": 180.40, "META": 475.20,
        "OANDA:EUR_USD": 1.0850, "OANDA:GBP_USD": 1.2720, "OANDA:USD_JPY": 156.40, "OANDA:USD_INR": 83.35,
        "BINANCE:BTCUSDT": 67800.0, "BINANCE:ETHUSDT": 3520.0, "BINANCE:SOLUSDT": 165.50, "BINANCE:DOGEUSDT": 0.145,
        "SPY": 525.40, "QQQ": 452.20, "DIA": 390.60
    };

    SECTORS.forEach(sec => {
        sec.symbols.forEach(sym => {
            const price = bases[sym.symbol] ?? 100.0;
            const history = Array.from({ length: 15 }, () => price * (1 + (Math.random() - 0.5) * 0.005));
            history.push(price);

            state[sym.symbol] = {
                symbol: sym.symbol,
                price,
                open: price * 0.99,
                high: price * 1.01,
                low: price * 0.98,
                close: price,
                volume: 500000,
                change: price * 0.01,
                changePct: 1.0,
                direction: "up",
                name: sym.displayName,
                category: sec.label.toLowerCase(),
                lastUpdate: now,
                history
            };
        });
    });
    
    return state;
};

export function useFCSSocket(activeSector: string, subscribeAll: boolean = false) {
    const [prices, setPrices] = useState<Record<string, PriceData>>(getInitialPricesState);
    const [connected, setConnected] = useState(false);
    const [status, setStatus] = useState<"connecting" | "connected" | "disconnected" | "error">("connecting");
    const socketRef = useRef<WebSocket | null>(null);

    const sectorSymbols = useMemo(() => {
        if (subscribeAll) {
            return ALL_SYMBOLS;
        }
        const sectorDef = SECTORS.find(s => s.label === activeSector);
        return sectorDef?.symbols ?? [];
    }, [activeSector, subscribeAll]);
    useEffect(() => {
        // Dynamically resolve websocket URL based on API env or window location
        let wsUrl = "ws://localhost:8000/ws/market";
        if (typeof window !== "undefined") {
            const apiEnv = process.env.NEXT_PUBLIC_API_URL;
            if (apiEnv) {
                wsUrl = apiEnv.replace(/^http/, "ws").replace(/\/$/, "") + "/ws/market";
            } else {
                const host = window.location.hostname;
                const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
                if (host === "localhost" || host === "127.0.0.1") {
                    wsUrl = `${protocol}//${host}:8000/ws/market`;
                } else {
                    wsUrl = `${protocol}//${window.location.host}/ws/market`;
                }
            }
        }

        
        const connectWS = () => {
            setStatus("connecting");
            const ws = new WebSocket(wsUrl);
            socketRef.current = ws;

            ws.onopen = () => {
                setConnected(true);
                setStatus("connected");
                console.log("WebSocket connected to python market engine");
            };

            ws.onmessage = (event) => {
                try {
                    const data = JSON.parse(event.data);
                    if (data.type === "tick" && data.data) {
                        const tickData = data.data as Record<string, any>;
                        
                        setPrices(prev => {
                            const next = { ...prev };
                            const now = Date.now();
                            
                            Object.entries(tickData).forEach(([symbol, info]) => {
                                const existing = prev[symbol];
                                const price = info.price ?? existing?.price ?? 0;
                                const history = [...(existing?.history ?? []), price].slice(-30);
                                
                                next[symbol] = {
                                    symbol,
                                    price,
                                    open: info.open ?? existing?.open ?? price * 0.99,
                                    high: info.high ?? existing?.high ?? price * 1.01,
                                    low: info.low ?? existing?.low ?? price * 0.98,
                                    close: price,
                                    volume: info.volume ?? existing?.volume ?? 100000,
                                    change: info.change ?? existing?.change ?? 0,
                                    changePct: info.change_pct ?? existing?.changePct ?? 0,
                                    direction: info.direction ?? existing?.direction ?? "flat",
                                    name: info.name ?? existing?.name ?? symbol,
                                    category: info.category ?? existing?.category ?? "stocks",
                                    lastUpdate: now,
                                    history
                                };
                            });
                            
                            return next;
                        });
                    }
                } catch (err) {
                    console.error("Error parsing websocket message:", err);
                }
            };

            ws.onclose = () => {
                setConnected(false);
                setStatus("disconnected");
                console.log("WebSocket disconnected. Retrying in 5s...");
                setTimeout(connectWS, 5000);
            };

            ws.onerror = () => {
                setStatus("error");
            };
        };

        connectWS();

        return () => {
            if (socketRef.current) {
                socketRef.current.close();
            }
        };
    }, []);

    // Local drift fallback loop so the UI updates smooth every second even between WS pushes
    useEffect(() => {
        const interval = setInterval(() => {
            setPrices(prev => {
                const next = { ...prev };
                const now = Date.now();
                
                // Fluctuate 1-3 random tickers
                const keys = Object.keys(next);
                const randomKeys = keys.sort(() => 0.5 - Math.random()).slice(0, 3);
                
                randomKeys.forEach(symbol => {
                    const existing = next[symbol];
                    if (!existing) return;
                    
                    const changeMultiplier = (Math.random() - 0.5) * 0.001; // tiny drift
                    const newPrice = existing.price * (1 + changeMultiplier);
                    const change = newPrice - existing.open;
                    const changePct = existing.open > 0 ? (change / existing.open) * 100 : 0;
                    
                    next[symbol] = {
                        ...existing,
                        price: newPrice,
                        close: newPrice,
                        high: newPrice > existing.high ? newPrice : existing.high,
                        low: newPrice < existing.low ? newPrice : existing.low,
                        change,
                        changePct,
                        direction: newPrice > existing.price ? "up" : newPrice < existing.price ? "down" : "flat",
                        lastUpdate: now,
                        history: [...existing.history, newPrice].slice(-30)
                    };
                });
                
                return next;
            });
        }, 1500);

        return () => clearInterval(interval);
    }, []);

    return { prices, connected, status, sectorSymbols };
}

export const API_URL = process.env.NEXT_PUBLIC_API_URL ? `${process.env.NEXT_PUBLIC_API_URL}/api/v1` : "http://127.0.0.1:8000/server/api/v1";

interface CacheEntry {
    data: any;
    expiry: number;
}

// Client-side in-memory cache map for high-speed instant navigation
const clientCache = new Map<string, CacheEntry>();

export interface ApiFetchOptions extends RequestInit {
    cacheTtlMs?: number;    // Custom TTL in milliseconds (if 0 or omitted and not matched by rules, caching is disabled)
    bypassCache?: boolean;  // Force fresh network fetch and refresh client cache
}

// Rules for data that doesn't change frequently (news, macro sentiment, AI analysis, funding stats).
// Note: Real-time stock prices (/market/snapshot) are explicitly NOT included.
const DEFAULT_CACHE_RULES: Array<{ match: (ep: string) => boolean; ttl: number }> = [
    { match: (ep) => ep === "/market/news", ttl: 5 * 60 * 1000 },             // 5 minutes
    { match: (ep) => ep.startsWith("/market/news/"), ttl: 15 * 60 * 1000 },    // 15 minutes
    { match: (ep) => ep === "/market/sentiment", ttl: 5 * 60 * 1000 },         // 5 minutes
    { match: (ep) => ep.includes("/analysis"), ttl: 15 * 60 * 1000 },          // 15 minutes
    { match: (ep) => ep === "/funding/stats", ttl: 5 * 60 * 1000 },            // 5 minutes
];

/**
 * Invalidate client-side API cache. If prefix is provided, only matching endpoints are purged.
 */
export function clearApiCache(endpointPrefix?: string) {
    if (!endpointPrefix) {
        clientCache.clear();
        return;
    }
    for (const key of clientCache.keys()) {
        if (key.includes(endpointPrefix)) {
            clientCache.delete(key);
        }
    }
}

export async function apiFetch(endpoint: string, options: ApiFetchOptions = {}) {
    const method = (options.method || "GET").toUpperCase();
    const token = typeof window !== 'undefined' ? localStorage.getItem("auth_token") : null;

    // Determine cache eligibility
    let cacheTtl = options.cacheTtlMs;
    if (cacheTtl === undefined && method === "GET" && !options.bypassCache) {
        const rule = DEFAULT_CACHE_RULES.find(r => r.match(endpoint));
        if (rule) {
            cacheTtl = rule.ttl;
        }
    }

    const cacheKey = `${token ? 'auth:' : 'anon:'}${endpoint}`;

    // Return cached response if valid
    if (method === "GET" && !options.bypassCache && cacheTtl && cacheTtl > 0) {
        const cached = clientCache.get(cacheKey);
        if (cached && cached.expiry > Date.now()) {
            return cached.data;
        }
    }

    // Invalidate related cache entries upon mutation
    if (method !== "GET") {
        if (endpoint.includes("/news")) clearApiCache("/market/news");
        if (endpoint.includes("/funding") || endpoint.includes("/campaign")) clearApiCache("/funding");
    }

    const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
    const headers: Record<string, string> = {
        ...(isFormData ? {} : { "Content-Type": "application/json" }),
        ...(token ? { "Authorization": `Bearer ${token}` } : {}),
        ...((options.headers as Record<string, string>) || {}),
    };

    const response = await fetch(`${API_URL}${endpoint}`, {
        ...options,
        headers,
    });

    if (!response.ok) {
        const error = await response.json().catch(() => ({ detail: "Unknown error" }));
        throw new Error(error.detail || response.statusText);
    }
    if (response.status === 204) {
        return null;
    }

    const data = await response.json();

    // Store successful GET response in client cache
    if (method === "GET" && cacheTtl && cacheTtl > 0) {
        clientCache.set(cacheKey, {
            data,
            expiry: Date.now() + cacheTtl
        });
    }

    return data;
}

/**
 * Downloads a file from an authenticated endpoint as a binary blob and triggers browser download.
 */
export async function apiDownloadFile(endpoint: string, fallbackFilename: string = "download") {
    const token = typeof window !== 'undefined' ? localStorage.getItem("auth_token") : null;
    const response = await fetch(`${API_URL}${endpoint}`, {
        headers: {
            ...(token ? { "Authorization": `Bearer ${token}` } : {}),
        },
    });

    if (!response.ok) {
        const error = await response.json().catch(() => ({ detail: "Download failed" }));
        throw new Error(error.detail || response.statusText);
    }

    const blob = await response.blob();
    const disposition = response.headers.get("Content-Disposition");
    let filename = fallbackFilename;
    if (disposition && disposition.includes("filename=")) {
        const matches = disposition.match(/filename="?([^";]+)"?/);
        if (matches && matches[1]) {
            filename = matches[1];
        }
    }

    const blobUrl = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = blobUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => window.URL.revokeObjectURL(blobUrl), 1000);
}

/**
 * Fetches an authenticated file as a Blob with its MIME type and returns an Object URL.
 */
export async function apiFetchBlob(endpoint: string): Promise<{ url: string; mimeType: string; revoke: () => void }> {
    const token = typeof window !== 'undefined' ? localStorage.getItem("auth_token") : null;
    const response = await fetch(`${API_URL}${endpoint}`, {
        headers: {
            ...(token ? { "Authorization": `Bearer ${token}` } : {}),
        },
    });

    if (!response.ok) {
        const error = await response.json().catch(() => ({ detail: "Preview load failed" }));
        throw new Error(error.detail || response.statusText);
    }

    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);
    return {
        url,
        mimeType: blob.type,
        revoke: () => window.URL.revokeObjectURL(url)
    };
}

/**
 * Streams Server-Sent Events (SSE) JSON payloads from an authenticated POST/GET endpoint.
 */
export async function apiStreamSse(
    endpoint: string,
    options: RequestInit,
    onEvent: (event: any) => void
): Promise<void> {
    const token = typeof window !== 'undefined' ? localStorage.getItem("auth_token") : null;
    const response = await fetch(`${API_URL}${endpoint}`, {
        ...options,
        headers: {
            "Content-Type": "application/json",
            "Accept": "text/event-stream",
            ...(token ? { "Authorization": `Bearer ${token}` } : {}),
            ...((options.headers as Record<string, string>) || {}),
        },
    });

    if (!response.ok) {
        const error = await response.json().catch(() => ({ detail: "Unknown error" }));
        throw new Error(error.detail || response.statusText);
    }
    if (!response.body) {
        throw new Error("Streaming not supported by browser response body.");
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";

    const processLines = (block: string) => {
        for (const rawLine of block.split(/\r?\n/)) {
            const line = rawLine.trim();
            if (!line || !line.startsWith("data:")) continue;
            const payload = line.slice(5).trim();
            if (!payload || payload === "[DONE]") continue;
            try {
                onEvent(JSON.parse(payload));
            } catch {
                // ignore malformed chunk
            }
        }
    };

    while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split(/\r?\n\r?\n/);
        buffer = parts.pop() || "";
        for (const part of parts) {
            processLines(part);
        }
    }

    if (buffer.trim()) {
        processLines(buffer);
    }
}

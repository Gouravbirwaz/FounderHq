const API_BASE = process.env.NEXT_PUBLIC_API_URL || "/server";
const API_URL = `${API_BASE}/api/v1`;

export async function apiFetch(endpoint: string, options: RequestInit = {}) {
    const token = typeof window !== 'undefined' ? localStorage.getItem("auth_token") : null;

    const headers = {
        "Content-Type": "application/json",
        ...(token ? { "Authorization": `Bearer ${token}` } : {}),
        ...options.headers,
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

    return response.json();
}

export async function apiFetchBlob(endpoint: string): Promise<{ url: string; mimeType: string; revoke: () => void }> {
    const token = typeof window !== "undefined" ? localStorage.getItem("auth_token") : null;
    const response = await fetch(`${API_URL}${endpoint}`, {
        headers: {
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
    });
    if (!response.ok) {
        const error = await response.json().catch(() => ({ detail: "Document load failed" }));
        throw new Error(error.detail || response.statusText);
    }
    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);
    return {
        url,
        mimeType: blob.type,
        revoke: () => window.URL.revokeObjectURL(url),
    };
}

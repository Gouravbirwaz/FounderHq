const API_BASE = process.env.NEXT_PUBLIC_API_URL;
if (!API_BASE) {
    throw new Error("NEXT_PUBLIC_API_URL is not set. Please add it to your .env file.");
}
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

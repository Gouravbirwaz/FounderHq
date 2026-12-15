"use client";
import { useState, useEffect, createContext, useContext } from "react";
import { usePathname, useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api";

export function isVendorAllowedPath(pathname: string | null): boolean {
    if (!pathname) return false;
    return (
        pathname === "/vendors" ||
        pathname.startsWith("/vendors/") ||
        pathname === "/login" ||
        pathname === "/register" ||
        pathname === "/"
    );
}

interface User {
    user_id: string;
    id?: string;
    name: string;
    email?: string;
    phone_number?: string;
    bio?: string;
    company?: string;
    role: "founder" | "investor" | "student" | "mentor" | string;
    vetting_badge?: boolean;
    is_accredited_investor?: boolean;
    kyc_verified?: boolean;
    kyb_verified?: boolean;
    avatar_url?: string;
    is_pro?: boolean;
    plan?: "free" | "pro" | string;
    call_credits?: number;
}

interface AuthContextType {
    user: User | null;
    loading: boolean;
    login: (token: string, userData: User) => void;
    logout: () => void;
    refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
    const [user, setUser] = useState<User | null>(null);
    const [loading, setLoading] = useState(true);
    const pathname = usePathname();
    const router = useRouter();

    const refreshUser = async () => {
        const token = localStorage.getItem("auth_token");
        if (!token) {
            setUser(null);
            setLoading(false);
            return;
        }

        try {
            const data = await apiFetch("/auth/me");
            const mappedUser: User = {
                user_id: data.id,
                id: data.id,
                name: data.name,
                email: data.email,
                phone_number: data.phone_number,
                bio: data.bio,
                company: data.company,
                role: data.role,
                vetting_badge: data.vetting_badge,
                is_accredited_investor: data.is_accredited_investor,
                kyc_verified: Boolean(data.kyc_verified),
                kyb_verified: Boolean(data.kyb_verified),
                avatar_url: data.avatar_url,
                is_pro: data.is_pro,
                plan: data.plan,
                call_credits: data.call_credits
            };
            setUser(mappedUser);
            localStorage.setItem("auth_user", JSON.stringify(mappedUser));
        } catch (e) {
            console.error("Auth refresh failed:", e);
            logout();
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        refreshUser();
    }, []);

    useEffect(() => {
        if (loading) return;
        if (user?.role === "vendor" && !isVendorAllowedPath(pathname)) {
            router.replace("/vendors/dashboard");
        }
    }, [loading, user, pathname, router]);

    const login = (token: string, userData: User) => {
        localStorage.setItem("auth_token", token);
        localStorage.setItem("auth_user", JSON.stringify(userData));
        setUser(userData);
    };

    const logout = () => {
        localStorage.removeItem("auth_token");
        localStorage.removeItem("auth_user");
        setUser(null);
    };

    return (
        <AuthContext.Provider value={{ user, loading, login, logout, refreshUser }}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const context = useContext(AuthContext);
    if (context === undefined) {
        throw new Error("useAuth must be used within an AuthProvider");
    }
    return context;
}

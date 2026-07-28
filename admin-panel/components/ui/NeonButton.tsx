"use client";
import { cn } from "@/lib/utils";
import { motion } from "framer-motion";
import { ReactNode, ButtonHTMLAttributes } from "react";

interface NeonButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
    children: ReactNode;
    variant?: "primary" | "secondary" | "ghost" | "danger";
    size?: "sm" | "md" | "lg";
    loading?: boolean;
}

const variantStyles = {
    primary: "bg-gradient-to-r from-[var(--accent-violet)] to-[var(--accent-cyan)] hover:brightness-105 text-[var(--surface-0)] font-semibold border border-[var(--accent-violet)]/20 shadow-sm transition-all duration-300",
    secondary: "bg-transparent border border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--surface-1)] hover:text-[var(--text-primary)] hover:border-[var(--border-hover)]",
    ghost: "bg-transparent border border-transparent text-[var(--text-tertiary)] hover:bg-[var(--surface-1)] hover:text-[var(--text-secondary)]",
    danger: "bg-[var(--accent-rose)]/10 border border-[var(--accent-rose)]/20 text-[var(--accent-rose)] hover:bg-[var(--accent-rose)]/20 hover:border-[var(--accent-rose)]/30",
};

const sizeStyles = {
    sm: "px-5 py-2 text-xs font-semibold tracking-wide",
    md: "px-8 py-2.5 text-sm font-semibold tracking-tight",
    lg: "px-10 py-3.5 text-base font-bold tracking-normal",
};

export function NeonButton({
    children,
    variant = "primary",
    size = "md",
    loading,
    className,
    disabled,
    ...props
}: NeonButtonProps) {
    return (
        <motion.button
            whileHover={{ scale: 1.01, y: -0.5 }}
            whileTap={{ scale: 0.99 }}
            className={cn(
                "relative inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-all duration-250 cursor-pointer select-none whitespace-nowrap overflow-hidden text-ellipsis",
                variantStyles[variant],
                sizeStyles[size],
                (disabled || loading) && "opacity-50 cursor-not-allowed pointer-events-none",
                className
            )}
            disabled={disabled || loading}
            {...(props as any)}
        >
            {loading && (
                <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            )}
            {children}
        </motion.button>
    );
}

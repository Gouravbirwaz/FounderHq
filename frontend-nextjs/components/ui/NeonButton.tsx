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
    primary: "bg-[var(--text-primary)] hover:opacity-90 text-[var(--surface-0)] font-semibold border border-[var(--text-primary)] transition-opacity duration-200",
    secondary: "bg-[var(--card-bg)] border border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)] hover:border-[var(--border-hover)]",
    ghost: "bg-transparent border border-transparent text-[var(--text-tertiary)] hover:bg-[var(--surface-2)] hover:text-[var(--text-secondary)]",
    danger: "bg-[var(--accent-rose)]/10 border border-[var(--accent-rose)]/30 text-[var(--accent-rose)] hover:bg-[var(--accent-rose)]/20",
};

const sizeStyles = {
    sm: "px-4 py-2 text-xs font-semibold tracking-wide",
    md: "px-6 py-2.5 text-sm font-semibold tracking-tight",
    lg: "px-8 py-3 text-base font-bold tracking-normal",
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
            whileTap={{ scale: 0.98 }}
            className={cn(
                "relative inline-flex items-center justify-center gap-2 rounded-[12px] font-medium transition-colors duration-200 cursor-pointer select-none whitespace-nowrap overflow-hidden text-ellipsis",
                variantStyles[variant],
                sizeStyles[size],
                (disabled || loading) && "opacity-50 cursor-not-allowed pointer-events-none",
                className
            )}
            disabled={disabled || loading}
            {...(props as any)}
        >
            {loading && (
                <span className="w-4 h-4 border-2 border-current/30 border-t-current rounded-full animate-spin" />
            )}
            {children}
        </motion.button>
    );
}

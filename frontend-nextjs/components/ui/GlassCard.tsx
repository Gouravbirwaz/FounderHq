"use client";
import { motion, HTMLMotionProps } from "framer-motion";
import { ReactNode } from "react";

interface GlassCardProps extends Omit<HTMLMotionProps<"div">, "style"> {
    children?: ReactNode;
    glow?: "violet" | "cyan" | "emerald" | "amber" | "none";
    className?: string;
    index?: number;
    style?: React.CSSProperties;
    noPadding?: boolean;
}

const BORDER_ACCENTS: Record<string, string> = {
    violet: "var(--accent-border)",
    cyan: "var(--border-hover)",
    emerald: "rgba(74, 222, 128, 0.35)",
    amber: "var(--border-hover)",
    none: "var(--border-default)",
};

export function GlassCard({ children, glow = "none", className, index = 0, style, noPadding, ...props }: GlassCardProps) {
    const borderColor = BORDER_ACCENTS[glow] || "var(--border-default)";

    return (
        <motion.div
            className={className}
            style={{
                background: "var(--card-bg)",
                border: `1px solid ${borderColor}`,
                borderRadius: "var(--radius-xl)",
                boxShadow: "none",
                padding: noPadding ? 0 : "24px",
                position: "relative",
                overflow: "hidden",
                transition: "border-color 0.2s ease, background-color 0.2s ease",
                display: "flex",
                flexDirection: "column",
                minHeight: 0,
                ...style,
            }}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1], delay: index * 0.03 }}
            whileHover={{
                borderColor: "var(--border-hover)",
            }}
            {...props}
        >
            <div style={{ position: "relative", zIndex: 1, display: "flex", flexDirection: "column", flex: 1, width: "100%" }}>
                {children}
            </div>
        </motion.div>
    );
}

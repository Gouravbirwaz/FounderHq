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

const GLOW_COLORS: Record<string, string> = {
    violet: "212, 178, 122", // Champaign Gold
    cyan: "223, 193, 154",   // Soft light Gold
    emerald: "110, 156, 122", // Sage Green
    amber: "181, 141, 83",   // Ochre Brass
    none: "",
};

export function GlassCard({ children, glow = "none", className, index = 0, style, noPadding, ...props }: GlassCardProps) {
    const glowRgb = GLOW_COLORS[glow];
    const hasGlow = glow !== "none";

    return (
        <motion.div
            className={className}
            style={{
                background: "var(--card-bg)",
                backdropFilter: "blur(28px) saturate(140%)",
                WebkitBackdropFilter: "blur(28px) saturate(140%)",
                border: hasGlow
                    ? `1px solid rgba(${glowRgb}, 0.25)`
                    : "1px solid var(--border-default)",
                borderRadius: "var(--radius-lg)",
                boxShadow: hasGlow
                    ? `0 0 0 1px rgba(${glowRgb}, 0.08), 0 12px 40px rgba(0,0,0,0.15), 0 0 40px rgba(${glowRgb}, 0.03)`
                    : "0 8px 32px rgba(0,0,0,0.04), 1px 1px 0px rgba(255,255,255,0.05) inset",
                padding: noPadding ? 0 : "24px",
                position: "relative",
                overflow: "hidden",
                transition: "all 0.4s cubic-bezier(0.16, 1, 0.3, 1)",
                display: "flex",
                flexDirection: "column",
                minHeight: 0,
                ...style,
            }}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1], delay: index * 0.04 }}
            whileHover={{
                borderColor: hasGlow
                    ? `rgba(${glowRgb}, 0.4)`
                    : "var(--border-hover)",
                boxShadow: hasGlow
                    ? `0 0 0 1px rgba(${glowRgb}, 0.15), 0 16px 48px rgba(0,0,0,0.22), 0 0 60px rgba(${glowRgb}, 0.06)`
                    : "0 12px 40px rgba(0,0,0,0.08), 1px 1px 0px rgba(255,255,255,0.08) inset",
                y: -1,
            }}
            {...props}
        >
            {/* Top edge shimmer */}
            <div style={{
                position: "absolute", top: 0, left: 0, right: 0, height: "1px",
                background: hasGlow
                    ? `linear-gradient(90deg, transparent 10%, rgba(${glowRgb}, 0.4) 50%, transparent 90%)`
                    : "linear-gradient(90deg, transparent 10%, rgba(255,255,255,0.12) 50%, transparent 90%)",
                pointerEvents: "none",
            }} />

            {/* Inner content */}
            <div style={{ position: "relative", zIndex: 1, display: "flex", flexDirection: "column", flex: 1, width: "100%" }}>
                {children}
            </div>
        </motion.div>
    );
}

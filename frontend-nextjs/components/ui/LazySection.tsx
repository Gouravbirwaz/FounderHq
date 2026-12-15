"use client";
import React, { useEffect, useRef } from "react";
import { useInView } from "@/hooks/useInView";

interface LazySectionProps {
    onVisible: () => void;
    minHeight?: number;
    rootMargin?: string;
    children: React.ReactNode;
}

/**
 * Region-of-interest wrapper that triggers `onVisible` once when scrolled into view.
 */
export function LazySection({
    onVisible,
    minHeight = 140,
    rootMargin = "140px",
    children,
}: LazySectionProps) {
    const { ref, hasEntered } = useInView<HTMLDivElement>({ rootMargin, once: true });
    const triggeredRef = useRef(false);

    useEffect(() => {
        if (hasEntered && !triggeredRef.current) {
            triggeredRef.current = true;
            onVisible();
        }
    }, [hasEntered, onVisible]);

    return (
        <div ref={ref} style={{ minHeight: hasEntered ? undefined : minHeight, width: "100%", minWidth: 0 }}>
            {children}
        </div>
    );
}

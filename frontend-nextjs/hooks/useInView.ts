"use client";
import { useEffect, useRef, useState } from "react";

interface UseInViewOptions {
    rootMargin?: string;
    threshold?: number;
    once?: boolean;
}

/**
 * Observe when a DOM element enters (or approaches) the viewport so heavy API fetches
 * can be deferred until the user scrolls to that region of interest.
 */
export function useInView<T extends HTMLElement = HTMLDivElement>({
    rootMargin = "140px",
    threshold = 0.01,
    once = true,
}: UseInViewOptions = {}) {
    const ref = useRef<T | null>(null);
    const [inView, setInView] = useState(false);
    const [hasEntered, setHasEntered] = useState(false);

    useEffect(() => {
        const el = ref.current;
        if (!el) return;

        if (typeof IntersectionObserver === "undefined") {
            setInView(true);
            setHasEntered(true);
            return;
        }

        const observer = new IntersectionObserver(
            (entries) => {
                const entry = entries[0];
                if (!entry) return;
                if (entry.isIntersecting) {
                    setInView(true);
                    setHasEntered(true);
                    if (once) {
                        observer.disconnect();
                    }
                } else if (!once) {
                    setInView(false);
                }
            },
            { rootMargin, threshold }
        );

        observer.observe(el);
        return () => observer.disconnect();
    }, [rootMargin, threshold, once]);

    return { ref, inView: once ? hasEntered : inView, hasEntered };
}

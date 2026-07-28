"use client";

import * as React from "react";
import { motion } from "framer-motion";

export function MonochromeToggle() {
    const [monochrome, setMonochrome] = React.useState(false);
    const [mounted, setMounted] = React.useState(false);

    React.useEffect(() => {
        setMounted(true);
        const isMono = localStorage.getItem("monochrome") === "true";
        setMonochrome(isMono);
        if (isMono) {
            document.documentElement.classList.add("monochrome");
        } else {
            document.documentElement.classList.remove("monochrome");
        }
    }, []);

    const toggleMonochrome = () => {
        const nextValue = !monochrome;
        setMonochrome(nextValue);
        localStorage.setItem("monochrome", String(nextValue));
        if (nextValue) {
            document.documentElement.classList.add("monochrome");
        } else {
            document.documentElement.classList.remove("monochrome");
        }
    };

    if (!mounted) {
        return (
            <div style={{ width: 38, height: 38, borderRadius: 11, background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.07)" }} />
        );
    }

    return (
        <motion.button
            whileHover={{ scale: 1.06 }}
            whileTap={{ scale: 0.94 }}
            onClick={toggleMonochrome}
            className="group flex items-center justify-center relative cursor-pointer transition-all duration-200"
            style={{
                width: 38,
                height: 38,
                borderRadius: 11,
                background: "transparent",
                border: "1px solid var(--border-default)",
                color: monochrome ? "var(--text-primary)" : "var(--text-secondary)",
            }}
            onMouseEnter={e => {
                e.currentTarget.style.color = "var(--text-primary)";
                e.currentTarget.style.borderColor = "var(--border-hover)";
            }}
            onMouseLeave={e => {
                e.currentTarget.style.color = monochrome ? "var(--text-primary)" : "var(--text-secondary)";
                e.currentTarget.style.borderColor = "var(--border-default)";
            }}
            title="Toggle Monochrome (B&W)"
        >
            <div 
                className="w-4 h-4 rounded-full border border-current flex overflow-hidden transition-transform group-hover:rotate-180 duration-500"
                style={{ borderWidth: "1.5px" }}
            >
                <div className="w-1/2 h-full bg-current" />
                <div className="w-1/2 h-full bg-transparent" />
            </div>
        </motion.button>
    );
}

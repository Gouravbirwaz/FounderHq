import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontSize: {
        xs: ["12px", { lineHeight: "16px" }],
        sm: ["13px", { lineHeight: "18px" }],
        base: ["14px", { lineHeight: "20px" }],
        lg: ["16px", { lineHeight: "24px" }],
        xl: ["18px", { lineHeight: "28px" }],
        "2xl": ["20px", { lineHeight: "28px" }],
        "3xl": ["24px", { lineHeight: "32px" }],
        "4xl": ["28px", { lineHeight: "36px" }],
        "5xl": ["32px", { lineHeight: "40px" }],
      },
      spacing: {
        "0.5": "2px",
        "1.5": "6px",
        "2.5": "10px",
        "3.5": "14px",
      },
      colors: {
        charcoal: {
          DEFAULT: "var(--surface-0)",
          50: "var(--surface-1)",
          100: "var(--surface-1)",
          200: "var(--surface-2)",
          300: "var(--surface-3)",
        },
        violet: {
          DEFAULT: "var(--accent-violet)",
          light: "var(--accent-cyan)",
          dark: "var(--accent-amber)",
          glow: "rgba(212, 178, 122, 0.15)",
        },
        cyan: {
          DEFAULT: "var(--accent-cyan)",
          light: "var(--accent-violet)",
          glow: "rgba(212, 178, 122, 0.15)",
        },
        glass: "var(--card-bg)",
        "glass-border": "var(--border-subtle)",
      },
      fontFamily: {
        sans: ["Outfit", "Inter", "system-ui", "sans-serif"],
        mono: ["JetBrains Mono", "monospace"],
      },
      letterSpacing: {
        tighter: "-0.04em",
        tight: "-0.02em",
      },
      backgroundImage: {
        "gradient-radial": "radial-gradient(var(--tw-gradient-stops))",
        "hero-gradient": "linear-gradient(135deg, var(--surface-0) 0%, var(--surface-1) 50%, var(--surface-2) 100%)",
        "violet-cyan": "linear-gradient(135deg, var(--accent-violet), var(--accent-cyan))",
        "violet-glow": "radial-gradient(ellipse at center, rgba(212, 178, 122, 0.08) 0%, transparent 70%)",
      },
      boxShadow: {
        "glass": "0 4px 24px rgba(0,0,0,0.1), inset 0 1px 0 rgba(255,255,255,0.05)",
        "violet-glow": "0 0 20px rgba(212, 178, 122, 0.15), 0 0 60px rgba(212, 178, 122, 0.05)",
        "cyan-glow": "0 0 20px rgba(212, 178, 122, 0.15)",
        "neon-border": "inset 0 0 0 1px rgba(212, 178, 122, 0.3)",
      },
      backdropBlur: {
        xs: "2px",
        glass: "28px",
      },
      animation: {
        "ticker-scroll": "ticker-scroll 30s linear infinite",
        "pulse-glow": "pulse-glow 2s ease-in-out infinite",
        "float": "float 6s ease-in-out infinite",
        "shimmer": "shimmer 2s linear infinite",
      },
      keyframes: {
        "ticker-scroll": {
          "0%": { transform: "translateX(0)" },
          "100%": { transform: "translateX(-50%)" },
        },
        "pulse-glow": {
          "0%, 100%": { boxShadow: "0 0 10px rgba(124,58,237,0.3)" },
          "50%": { boxShadow: "0 0 30px rgba(124,58,237,0.7), 0 0 60px rgba(124,58,237,0.3)" },
        },
        "float": {
          "0%, 100%": { transform: "translateY(0px)" },
          "50%": { transform: "translateY(-10px)" },
        },
        "shimmer": {
          "0%": { backgroundPosition: "-200% 0" },
          "100%": { backgroundPosition: "200% 0" },
        },
      },
    },
  },
  plugins: [],
};

export default config;

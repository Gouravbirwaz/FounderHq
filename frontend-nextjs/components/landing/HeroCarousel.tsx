"use client";

import { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { cn } from "@/lib/utils";

/* ------------------------------------------------------------------ */
/*  Slide data — Indian founder stories                               */
/* ------------------------------------------------------------------ */

const slides = [
  {
    founders: "Nithin and Nikhil Kamath",
    company: "Zerodha",
    headline: "Zerodha became India's largest stock broker",
    story: "Started from a small office in Bangalore with a vision to democratize trading.",
    outcome: "$1B+ revenue",
    gradient: "radial-gradient(ellipse at 30% 40%, rgba(99,102,241,0.06) 0%, transparent 70%)",
  },
  {
    founders: "Harshil Mathur and Shashank Kumar",
    company: "Razorpay",
    headline: "Razorpay powers millions of businesses",
    story: "Built a payments API in a Jaipur apartment that changed how India transacts online.",
    outcome: "$7.5B valuation",
    gradient: "radial-gradient(ellipse at 70% 30%, rgba(56,189,248,0.06) 0%, transparent 70%)",
  },
  {
    founders: "Kunal Shah",
    company: "CRED",
    headline: "CRED hit $6.4B in just three years",
    story: "Saw an opportunity in rewarding credit card payments nobody else noticed.",
    outcome: "$6.4B valuation",
    gradient: "radial-gradient(ellipse at 50% 60%, rgba(99,102,241,0.05) 0%, transparent 70%)",
  },
  {
    founders: "Bhavish Aggarwal and Ankit Bhati",
    company: "Ola",
    headline: "Ola grew into a ride-hailing giant",
    story: "Launched with just 3 cars in Mumbai and scaled to 250+ cities across India.",
    outcome: "$7.3B valuation",
    gradient: "radial-gradient(ellipse at 25% 50%, rgba(168,85,247,0.05) 0%, transparent 70%)",
  },
  {
    founders: "Deepinder Goyal and Pankaj Chaddah",
    company: "Zomato",
    headline: "Zomato went public at $12B on NSE",
    story: "Started by scanning restaurant menus in Delhi and built a food-tech empire.",
    outcome: "$12B IPO",
    gradient: "radial-gradient(ellipse at 65% 45%, rgba(99,102,241,0.06) 0%, transparent 70%)",
  },
  {
    founders: "Alakh Pandey",
    company: "PhysicsWallah",
    headline: "PhysicsWallah became a unicorn edtech",
    story: "Taught students from a small YouTube channel, making quality education accessible to all.",
    outcome: "$1.1B valuation",
    gradient: "radial-gradient(ellipse at 40% 35%, rgba(16,185,129,0.05) 0%, transparent 70%)",
  },
] as const;

/* ------------------------------------------------------------------ */
/*  Animation variants                                                */
/* ------------------------------------------------------------------ */

const slideVariants = {
  enter: { opacity: 0, y: 32 },
  center: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -24 },
};

/* ------------------------------------------------------------------ */
/*  Component                                                         */
/* ------------------------------------------------------------------ */

export function HeroCarousel() {
  const [current, setCurrent] = useState(0);
  const [paused, setPaused] = useState(false);

  /* Auto-advance --------------------------------------------------- */
  const advance = useCallback(() => {
    setCurrent((prev) => (prev + 1) % slides.length);
  }, []);

  useEffect(() => {
    if (paused) return;
    const id = setInterval(advance, 5000);
    return () => clearInterval(id);
  }, [paused, advance]);

  /* Derived -------------------------------------------------------- */
  const slide = slides[current];

  return (
    <section
      className="relative flex flex-col bg-[var(--surface-0)]"
    >
      {/* ── Carousel ─────────────────────────────────────────────── */}
      <div
        className="relative min-h-[90vh] flex flex-col items-center justify-center overflow-hidden"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
      >
        {/* Subtle gradient bg per slide */}
        <AnimatePresence mode="wait">
          <motion.div
            key={`bg-${current}`}
            className="absolute inset-0 pointer-events-none"
            style={{ background: slide.gradient }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.8 }}
          />
        </AnimatePresence>

        {/* Slide content */}
        <div className="relative z-10 w-full max-w-4xl mx-auto px-6 text-center">
          <AnimatePresence mode="wait">
            <motion.div
              key={current}
              variants={slideVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
              className="flex flex-col items-center gap-6"
            >
              {/* Founders */}
              <p className="text-lg font-medium text-[var(--text-secondary)] tracking-wide">
                {slide.founders}
              </p>

              {/* Massive headline */}
              <h1
                className="text-5xl md:text-6xl lg:text-7xl font-black text-[var(--text-primary)] leading-[1.05] tracking-tight max-w-3xl"
              >
                {slide.headline}
              </h1>

              {/* Outcome badge */}
              <span className="inline-block mt-1 px-4 py-1.5 rounded-full text-sm font-semibold text-[var(--accent-violet)] bg-[var(--accent-violet)]/10 border border-[var(--accent-violet)]/20">
                {slide.outcome}
              </span>

              {/* Story */}
              <p className="text-base md:text-lg text-[var(--text-tertiary)] max-w-xl leading-relaxed">
                {slide.story}
              </p>
            </motion.div>
          </AnimatePresence>
        </div>

        {/* ── Dot indicators ─────────────────────────────────────── */}
        <div className="absolute bottom-10 left-1/2 -translate-x-1/2 flex items-center gap-2.5 z-20">
          {slides.map((_, idx) => (
            <button
              key={idx}
              onClick={() => setCurrent(idx)}
              aria-label={`Go to slide ${idx + 1}`}
              className={cn(
                "rounded-full transition-all duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-violet)]/40",
                idx === current
                  ? "w-8 h-2.5 bg-[var(--accent-violet)]"
                  : "w-2.5 h-2.5 bg-[var(--border-default)] hover:bg-[var(--border-hover)]"
              )}
            />
          ))}
        </div>
      </div>

      {/* ── Inspirational quote ──────────────────────────────────── */}
      <div className="w-full border-t border-[var(--border-default)] bg-[var(--surface-0)]">
        <div className="max-w-3xl mx-auto px-6 py-16 md:py-20 flex justify-center">
          <blockquote className="relative pl-5 border-l-[3px] border-[var(--accent-violet)]">
            <p className="text-lg md:text-xl italic text-[var(--text-tertiary)] leading-relaxed">
              &ldquo;Build something people want. That&rsquo;s the fundamental thing.&rdquo;
            </p>
            <footer className="mt-3 text-sm font-semibold text-[var(--accent-violet)] not-italic tracking-wide">
              — FounderHQ
            </footer>
          </blockquote>
        </div>
      </div>
    </section>
  );
}

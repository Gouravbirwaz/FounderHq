"use client";

import { motion } from "framer-motion";
import Link from "next/link";

const articles = [
  { title: "The Rise of UPI Payments", date: "December 2024" },
  { title: "Building for Bharat: Tier 2 & 3 Cities", date: "November 2024" },
  { title: "AI-First Startups in India", date: "October 2024" },
  { title: "Fundraising in 2024: What's Changed", date: "September 2024" },
];

const essays = [
  "Start with Why",
  "The Art of the Pivot",
  "Hiring Your First 10",
  "Fundraising Without FOMO",
  "Scaling Beyond Metro Cities",
];

export function KnowledgeSection() {
  return (
    <section className="bg-[var(--surface-0)] py-24 px-6">
      <div className="max-w-6xl mx-auto">
        {/* Section Header */}
        <motion.h2
          className="text-3xl font-bold text-[var(--text-primary)] mb-12"
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-80px" }}
          transition={{ duration: 0.6, ease: "easeOut" }}
        >
          Knowledge &amp; News
        </motion.h2>

        {/* Two-Column Layout */}
        <motion.div
          className="grid grid-cols-1 lg:grid-cols-5 gap-8 mb-16"
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-60px" }}
          transition={{ duration: 0.6, ease: "easeOut", delay: 0.1 }}
        >
          {/* LEFT — Featured Article (60%) */}
          <Link
            href="/news"
            className="lg:col-span-3 group block"
          >
            <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[var(--surface-1)] via-[var(--surface-2)] to-[var(--surface-1)] border border-[var(--border-default)] p-10 md:p-12 h-full min-h-[320px] flex flex-col justify-end transition-shadow duration-300 group-hover:shadow-lg">
              {/* Tag */}
              <span className="inline-block self-start bg-[var(--accent-cta)] text-[var(--accent-contrast)] text-xs font-bold tracking-wider uppercase px-3 py-1 rounded-full mb-6">
                Featured
              </span>

              <h3 className="text-2xl font-bold text-[var(--text-primary)] mb-3 group-hover:text-[var(--accent-violet)] transition-colors duration-300">
                Why India&apos;s Startup Ecosystem is the Future
              </h3>

              <p className="text-base text-[var(--text-secondary)] leading-relaxed max-w-lg">
                An in-depth look at the factors driving India&apos;s startup
                revolution
              </p>
            </div>
          </Link>

          {/* RIGHT — Article List (40%) */}
          <div className="lg:col-span-2 flex flex-col justify-between">
            {articles.map((article, index) => (
              <Link
                key={article.title}
                href="/news"
                className={`group/item block py-5 ${
                  index < articles.length - 1
                    ? "border-b border-[var(--border-default)]"
                    : ""
                }`}
              >
                <h4 className="font-medium text-base text-[var(--text-primary)] mb-1 transition-colors duration-200 group-hover/item:text-[var(--accent-violet)]">
                  {article.title}
                </h4>
                <span className="text-sm text-[var(--text-tertiary)]">{article.date}</span>
              </Link>
            ))}
          </div>
        </motion.div>

        {/* Founder Essays */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-60px" }}
          transition={{ duration: 0.5, ease: "easeOut", delay: 0.2 }}
        >
          <h3 className="text-lg font-bold text-[var(--text-primary)] mb-5">
            Founder Essays
          </h3>

          <div className="flex flex-wrap gap-x-8 gap-y-3">
            {essays.map((essay) => (
              <Link
                key={essay}
                href="/news"
                className="text-sm text-[var(--text-secondary)] hover:text-[var(--accent-violet)] transition-colors duration-200"
              >
                {essay} ›
              </Link>
            ))}
          </div>
        </motion.div>
      </div>
    </section>
  );
}

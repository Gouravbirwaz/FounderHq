"use client";

import { motion } from "framer-motion";
import Link from "next/link";

const startups = [
  {
    company: "Zerodha",
    founders: "Nithin & Nikhil Kamath",
    desc: "India's largest retail stockbroker by volume",
    outcome: "$1B+ Revenue",
  },
  {
    company: "Razorpay",
    founders: "Harshil Mathur & Shashank Kumar",
    desc: "Full-stack payments and banking platform",
    outcome: "$7.5B Valuation",
  },
  {
    company: "CRED",
    founders: "Kunal Shah",
    desc: "Rewards platform for credit card users",
    outcome: "$6.4B Valuation",
  },
  {
    company: "Zomato",
    founders: "Deepinder Goyal",
    desc: "Food delivery and restaurant discovery",
    outcome: "$12B IPO",
  },
  {
    company: "Ola",
    founders: "Bhavish Aggarwal",
    desc: "Ride-hailing and EV manufacturing",
    outcome: "$7.3B Valuation",
  },
  {
    company: "Meesho",
    founders: "Vidit Aatrey & Sanjeev Barnwal",
    desc: "Social commerce for small businesses",
    outcome: "$4.9B Valuation",
  },
  {
    company: "Groww",
    founders: "Lalit Keshre",
    desc: "Investment platform for stocks and mutual funds",
    outcome: "$3B Valuation",
  },
  {
    company: "PhonePe",
    founders: "Sameer Nigam",
    desc: "Digital payments and financial services",
    outcome: "$12B Valuation",
  },
];

export function StartupShowcase() {
  return (
    <section className="bg-[var(--surface-1)] py-20 md:py-24">
      <div className="max-w-7xl mx-auto px-6 lg:px-8">
        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-60px" }}
          transition={{ duration: 0.5 }}
          className="flex items-end justify-between mb-10"
        >
          <h2 className="text-3xl font-bold text-[var(--text-primary)]">
            Backed by FounderHQ
          </h2>
          <Link
            href="/incubator"
            className="text-sm font-semibold text-[var(--accent-violet)] hover:text-[var(--accent-violet)]/80 transition-colors hidden sm:inline-flex items-center gap-1"
          >
            All startups →
          </Link>
        </motion.div>

        {/* Scrollable Row */}
        <style>{`
          .startup-scroll::-webkit-scrollbar { display: none; }
        `}</style>
        <div
          className="startup-scroll flex gap-5 overflow-x-auto scroll-smooth pb-4"
          style={{
            scrollSnapType: "x mandatory",
            scrollbarWidth: "none",
            msOverflowStyle: "none",
            WebkitOverflowScrolling: "touch",
          }}
        >
          {startups.map((startup, idx) => (
            <motion.div
              key={startup.company}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-40px" }}
              transition={{ duration: 0.4, delay: idx * 0.06 }}
              className="min-w-[300px] max-w-[320px] flex-shrink-0"
              style={{ scrollSnapAlign: "start" }}
            >
              <div className="h-full rounded-2xl border border-[var(--border-default)] bg-[var(--surface-2)] p-6 flex flex-col justify-between gap-4 hover:border-[var(--border-hover)] transition-colors duration-200">
                {/* Company Info */}
                <div className="space-y-2">
                  <h3 className="text-lg font-bold text-[var(--text-primary)]">
                    {startup.company}
                  </h3>
                  <p className="text-sm text-[var(--text-secondary)]">{startup.founders}</p>
                  <p className="text-sm text-[var(--text-tertiary)] leading-relaxed">
                    {startup.desc}
                  </p>
                </div>

                {/* Outcome Badge */}
                <div>
                  <span className="inline-block text-xs font-semibold text-[var(--accent-violet)] bg-[var(--accent-violet)]/10 px-3 py-1.5 rounded-full">
                    {startup.outcome}
                  </span>
                </div>
              </div>
            </motion.div>
          ))}
        </div>


        {/* Mobile link */}
        <div className="mt-6 sm:hidden">
          <Link
            href="/incubator"
            className="text-sm font-semibold text-[var(--accent-violet)] hover:text-[var(--accent-violet)]/80 transition-colors"
          >
            All startups →
          </Link>
        </div>
      </div>
    </section>
  );
}

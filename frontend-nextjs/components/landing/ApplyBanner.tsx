"use client";

import { motion } from "framer-motion";
import Link from "next/link";

export function ApplyBanner() {
  return (
    <section className="bg-[var(--accent-violet)]">
      <motion.div
        className="max-w-4xl mx-auto px-6 py-20 text-center"
        initial={{ opacity: 0, y: 24 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: "-80px" }}
        transition={{ duration: 0.7, ease: "easeOut" }}
      >
        <h2 className="text-3xl md:text-4xl font-bold text-white mb-4">
          We fund companies at the earliest stage.
        </h2>

        <p className="text-lg text-white/80 mb-10 max-w-xl mx-auto">
          No revenue required. No product required. Just ambition.
        </p>

        <Link
          href="/register"
          className="inline-block bg-white text-[var(--accent-violet)] font-bold text-base rounded-full px-8 py-4 hover:bg-white/90 transition-colors duration-200"
        >
          Apply Now
        </Link>
      </motion.div>
    </section>
  );
}

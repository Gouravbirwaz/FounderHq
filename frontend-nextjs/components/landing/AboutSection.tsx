"use client";

import { motion } from "framer-motion";

const team = [
  {
    name: "Gourav Birwaz",
    role: "Founder & CEO",
    bio: "Building the future of Indian startup ecosystem",
    initials: "GB",
  },
  {
    name: "FounderHQ Team",
    role: "Engineering",
    bio: "Crafting tools for the next generation of founders",
    initials: "FH",
  },
];

export function AboutSection() {
  return (
    <section className="bg-[var(--surface-0)] py-24 md:py-32">
      <div className="max-w-4xl mx-auto px-6 lg:px-8">
        {/* Main Text Block */}
        <motion.p
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-80px" }}
          transition={{ duration: 0.6 }}
          className="text-xl md:text-2xl font-normal text-[var(--text-primary)] leading-relaxed md:leading-[1.7]"
        >
          In 2024, FounderHQ developed a new model for empowering early-stage
          startups in India. We connect founders with investors, mentors, and
          resources through live pitching huddles, secure escrow-based funding,
          and real-time market intelligence. But FounderHQ doesn&apos;t end at
          funding. We and our community continue to support founders for the
          life of their company, and beyond.
        </motion.p>

        {/* Divider */}
        <div className="border-t border-[var(--border-default)] my-16" />

        {/* Team Profiles */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-60px" }}
          transition={{ duration: 0.5, delay: 0.15 }}
          className="grid grid-cols-1 sm:grid-cols-2 gap-8"
        >
          {team.map((member) => (
            <div key={member.name} className="flex items-start gap-4">
              {/* Avatar */}
              <div className="w-12 h-12 rounded-full bg-[var(--surface-1)] flex items-center justify-center flex-shrink-0">
                <span className="text-sm font-bold text-[var(--text-secondary)]">
                  {member.initials}
                </span>
              </div>

              {/* Info */}
              <div className="space-y-0.5">
                <h3 className="text-base font-bold text-[var(--text-primary)]">
                  {member.name}
                </h3>
                <p className="text-sm text-[var(--text-secondary)]">{member.role}</p>
                <p className="text-sm text-[var(--text-tertiary)] leading-relaxed pt-0.5">
                  {member.bio}
                </p>
              </div>
            </div>
          ))}
        </motion.div>
      </div>
    </section>
  );
}

"use client";

import { motion } from "framer-motion";

const teamMembers = [
  {
    name: "Arjun Mehta",
    initials: "AM",
    role: "Angel Investor",
    batch: "Batch 1",
    bio: "Backed 40+ startups across fintech and SaaS. Ex-Goldman Sachs.",
  },
  {
    name: "Priya Sharma",
    initials: "PS",
    role: "Startup Mentor",
    batch: "Batch 2",
    bio: "Co-founded a $200M logistics startup. IIT Delhi alumna.",
  },
  {
    name: "Rahul Verma",
    initials: "RV",
    role: "Tech Advisor",
    batch: "Batch 1",
    bio: "Former CTO at a fintech unicorn. 15+ years in engineering.",
  },
  {
    name: "Sneha Patel",
    initials: "SP",
    role: "Growth Partner",
    batch: "Batch 3",
    bio: "Led growth at three Y Combinator startups. Expert in GTM strategy.",
  },
  {
    name: "Vikram Singh",
    initials: "VS",
    role: "Legal Advisor",
    batch: "Batch 1",
    bio: "Corporate lawyer specializing in startup fundraising and compliance.",
  },
  {
    name: "Ananya Iyer",
    initials: "AI",
    role: "Product Mentor",
    batch: "Batch 2",
    bio: "Built products used by 50M+ users. Ex-Flipkart, Ex-Swiggy.",
  },
  {
    name: "Karthik Rao",
    initials: "KR",
    role: "Venture Partner",
    batch: "Batch 3",
    bio: "Managing Partner at a $100M early-stage fund focused on India.",
  },
  {
    name: "Meera Joshi",
    initials: "MJ",
    role: "Operations",
    batch: "Batch 1",
    bio: "Scaled operations for a food-delivery unicorn from 0 to 100 cities.",
  },
];

const avatarGradients = [
  "from-orange-400 to-rose-400",
  "from-blue-400 to-indigo-400",
  "from-emerald-400 to-teal-400",
  "from-violet-400 to-purple-400",
  "from-amber-400 to-yellow-400",
  "from-cyan-400 to-blue-400",
  "from-pink-400 to-rose-400",
  "from-lime-400 to-green-400",
];

const containerVariants: any = {
  hidden: {},
  visible: {
    transition: {
      staggerChildren: 0.08,
    },
  },
};

const cardVariants: any = {
  hidden: { opacity: 0, y: 24 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.5, ease: "easeOut" },
  },
};

export function TeamGrid() {
  return (
    <section className="bg-[var(--surface-2)] py-24 px-6">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <motion.div
          className="text-center mb-16"
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-80px" }}
          transition={{ duration: 0.6, ease: "easeOut" }}
        >
          <h2 className="text-3xl font-bold text-[var(--text-primary)] mb-3">
            Our Mentors &amp; Partners
          </h2>
          <p className="text-base text-[var(--text-secondary)]">
            Every mentor was a founder first
          </p>
        </motion.div>

        {/* Grid */}
        <motion.div
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8"
          variants={containerVariants}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, margin: "-60px" }}
        >
          {teamMembers.map((member, index) => (
            <motion.div
              key={member.name}
              variants={cardVariants}
              className="group flex flex-col items-center text-center p-6 rounded-2xl border border-transparent hover:border-[var(--border-default)] hover:bg-[var(--surface-1)] hover:shadow-lg transition-all duration-300 hover:scale-[1.02] cursor-default"
            >
              {/* Avatar */}
              <div
                className={`w-20 h-20 rounded-full bg-gradient-to-br ${avatarGradients[index % avatarGradients.length]} flex items-center justify-center mb-5 shadow-sm`}
              >
                <span className="text-white text-lg font-bold tracking-wide">
                  {member.initials}
                </span>
              </div>

              {/* Name */}
              <h3 className="font-bold text-base text-[var(--text-primary)] mb-1">
                {member.name}
              </h3>

              {/* Role */}
              <p className="text-sm text-[var(--accent-violet)] font-medium mb-1">
                {member.role}
              </p>

              {/* Batch */}
              <span className="text-xs text-[var(--text-tertiary)] mb-3">{member.batch}</span>

              {/* Bio */}
              <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                {member.bio}
              </p>
            </motion.div>
          ))}
        </motion.div>
      </div>
    </section>
  );
}

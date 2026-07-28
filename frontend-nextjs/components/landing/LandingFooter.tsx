"use client";

import Link from "next/link";

const footerSections = [
  {
    title: "Programs",
    links: [
      { label: "FHQ Program", href: "/community" },
      { label: "Incubator", href: "/incubator" },
      { label: "Huddle Sessions", href: "/huddle" },
      { label: "Find Co-Founders", href: "/community" },
    ],
  },
  {
    title: "Resources",
    links: [
      { label: "Startup Directory", href: "/incubator" },
      { label: "Market Terminal", href: "/market" },
      { label: "Funding", href: "/funding" },
      { label: "News", href: "/news" },
      { label: "Vault", href: "/vault" },
    ],
  },
  {
    title: "Company",
    links: [
      { label: "Community", href: "/community" },
      { label: "Profile", href: "/profile" },
      { label: "Messages", href: "/message" },
      { label: "Privacy Policy", href: "#" },
      { label: "Terms of Use", href: "#" },
    ],
  },
];

const socialLinks = [
  {
    label: "Twitter",
    letter: "X",
    href: "https://twitter.com",
  },
  {
    label: "LinkedIn",
    letter: "in",
    href: "https://linkedin.com",
  },
  {
    label: "YouTube",
    letter: "▶",
    href: "https://youtube.com",
  },
  {
    label: "Instagram",
    letter: "IG",
    href: "https://instagram.com",
  },
];

export function LandingFooter() {
  return (
    <footer className="bg-[var(--surface-0)] border-t border-[var(--border-default)]">
      <div className="mx-auto max-w-7xl px-6 lg:px-8 py-12 lg:py-16">
        {/* Top section — Logo + Brand Block */}
        <div className="flex flex-col items-center justify-center text-center w-full">
          <Link href="/" className="inline-flex items-center gap-2.5 justify-center">
            <img
              src="/logo.png"
              alt="FounderHQ"
              width={32}
              height={32}
              className="h-8 w-8"
            />
            <span className="text-[var(--text-primary)] text-lg font-bold tracking-tight">
              FounderHQ
            </span>
          </Link>
          <p className="mt-4 text-sm leading-relaxed text-[var(--text-secondary)] text-center max-w-md">
            Empowering founders with the community, tools, and resources to
            build world-changing startups.
          </p>
        </div>

        {/* Divider */}
        <div className="mt-10 pt-8 border-t border-[var(--border-default)]">
          <div className="flex flex-col items-center justify-center gap-6 text-center">
            {/* Social Icons */}
            <div className="flex items-center justify-center gap-3">
              {socialLinks.map((social) => (
                <a
                  key={social.label}
                  href={social.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={social.label}
                  className="flex items-center justify-center w-9 h-9 rounded-full border border-[var(--border-default)] bg-[var(--surface-2)] text-[var(--text-secondary)] text-xs font-bold transition-all duration-200 hover:text-[var(--text-primary)] hover:border-[var(--border-hover)] hover:shadow-sm"
                >
                  {social.letter}
                </a>
              ))}
            </div>

            {/* Copyright */}
            <p className="text-sm text-[var(--text-tertiary)]">
              © 2026 FounderHQ Technologies Pvt. Ltd.
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
}

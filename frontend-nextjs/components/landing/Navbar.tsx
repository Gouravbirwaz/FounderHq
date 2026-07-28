"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { Menu, X } from "lucide-react";

const navLinks: any[] = [];

export function Navbar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 10);
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    handleScroll();
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  // Lock body scroll when mobile menu is open
  useEffect(() => {
    if (mobileOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [mobileOpen]);

  return (
    <nav
      className={cn(
        "fixed top-0 left-0 right-0 z-50 transition-all duration-300",
        scrolled
          ? "bg-[var(--surface-0)]/90 backdrop-blur-md shadow-[0_1px_3px_rgba(0,0,0,0.05)]"
          : "bg-[var(--surface-0)]"
      )}
    >
      {/* Bottom border */}
      <div className="absolute bottom-0 left-0 right-0 h-px bg-[var(--border-default)]" />

      <div className="mx-auto max-w-7xl px-6 lg:px-8">
        <div className="flex items-center justify-between py-4">
          {/* Left — Logo + Brand */}
          <Link
            href="/"
            className="flex items-center gap-2.5 shrink-0"
          >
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

          {/* Center — Desktop Nav Links */}
          <div className="hidden md:flex items-center gap-1">
            {navLinks.map((link) => (
              <Link
                key={link.label}
                href={link.href}
                className="px-4 py-2 text-sm font-medium text-[var(--text-secondary)] rounded-lg transition-colors duration-200 hover:text-[var(--text-primary)] hover:bg-[var(--surface-1)]"
              >
                {link.label}
              </Link>
            ))}
          </div>

          {/* Right — Auth Actions */}
          <div className="hidden md:flex items-center gap-3">
            <Link
              href="/login"
              className="inline-flex items-center justify-center px-4 py-2 text-sm font-medium text-[var(--text-secondary)] transition-colors duration-200 hover:text-[var(--text-primary)]"
            >
              Log in
            </Link>
            <Link
              href="/register"
              className="inline-flex items-center justify-center px-5 py-2.5 text-sm font-semibold text-white bg-[var(--accent-violet)] rounded-full transition-colors duration-200 hover:bg-[var(--accent-violet)]/90"
            >
              Apply
            </Link>
          </div>

          {/* Mobile — Hamburger */}
          <button
            type="button"
            onClick={() => setMobileOpen(!mobileOpen)}
            className="md:hidden flex items-center justify-center w-10 h-10 rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-1)] hover:text-[var(--text-primary)]"
            aria-label={mobileOpen ? "Close menu" : "Open menu"}
          >
            {mobileOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </div>

      {/* Mobile Menu — Slide-down */}
      <div
        className={cn(
          "md:hidden overflow-hidden transition-all duration-300 ease-in-out bg-[var(--surface-2)] border-t border-[var(--border-default)]",
          mobileOpen ? "max-h-[400px] opacity-100" : "max-h-0 opacity-0"
        )}
      >
        <div className="px-6 py-4 space-y-1">
          {navLinks.map((link) => (
            <Link
              key={link.label}
              href={link.href}
              onClick={() => setMobileOpen(false)}
              className="block px-4 py-3 text-base font-medium text-[var(--text-secondary)] rounded-lg transition-colors duration-200 hover:text-[var(--text-primary)] hover:bg-[var(--surface-1)]"
            >
              {link.label}
            </Link>
          ))}

          <div className="pt-3 mt-3 border-t border-[var(--border-default)] space-y-2">
            <Link
              href="/login"
              onClick={() => setMobileOpen(false)}
              className="block px-4 py-3 text-base font-medium text-[var(--text-secondary)] rounded-lg transition-colors duration-200 hover:text-[var(--text-primary)] hover:bg-[var(--surface-1)]"
            >
              Log in
            </Link>
            <Link
              href="/register"
              onClick={() => setMobileOpen(false)}
              className="block w-full text-center px-5 py-3 text-base font-semibold text-white bg-[var(--accent-violet)] rounded-full transition-colors duration-200 hover:bg-[var(--accent-violet)]/90"
            >
              Apply
            </Link>
          </div>
        </div>
      </div>
    </nav>
  );
}

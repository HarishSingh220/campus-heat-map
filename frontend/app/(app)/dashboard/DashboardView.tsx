"use client";

import Link from "next/link";

import { Stamp } from "@/components/Stamp";
import { buttonClass, PAGE_PAD } from "@/lib/styles";

const QUICK_LINKS = [
  { href: "/feed", label: "Event Feed", description: "Ongoing and upcoming campus events." },
  { href: "/peers", label: "Peers Map", description: "See where friends are around campus." },
  { href: "/forum", label: "The Forum", description: "Event notices, comments and reactions." },
  { href: "/profile", label: "Profile & Settings", description: "Manage your account and preferences." },
] as const;

export function DashboardView() {
  return (
    <div className={PAGE_PAD}>
      <header className="border-b-2 border-ink pb-6">
        <Stamp tone="ink" size="sm">
          Placeholder
        </Stamp>
        <h1 className="mt-3 font-headline text-4xl font-black leading-[0.95] tracking-[-0.015em] sm:text-5xl">
          Dashboard
        </h1>
        <p className="mt-3 max-w-[58ch] text-[1.05rem] leading-relaxed text-ink/90">
          Summary view of everything happening around campus. Use the sidebar on
          desktop or the bottom bar on mobile to jump between features.
        </p>
      </header>

      <section
        aria-label="Features"
        className="mt-7 grid gap-4 sm:grid-cols-2"
      >
        {QUICK_LINKS.map((item) => (
          <div
            key={item.href}
            className="flex flex-col justify-between gap-4 border-2 border-ink p-5"
          >
            <div>
              <h2 className="font-headline text-2xl font-extrabold leading-tight">
                {item.label}
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-faded">
                {item.description}
              </p>
            </div>
            <Link
              href={item.href}
              className={`${buttonClass("outline", { size: "sm" })} self-start`}
            >
              Open
            </Link>
          </div>
        ))}
      </section>
    </div>
  );
}

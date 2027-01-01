"use client";

import Link from "next/link";

import { Stamp } from "@/components/Stamp";
import { buttonClass, PAGE_PAD } from "@/lib/styles";

const QUICK_LINKS = [
  {
    href: "/feed",
    section: "Campus activity",
    label: "Event Feed",
    description:
      "A stream for ongoing and upcoming campus events. This section is being prepared; published notices are on the Forum.",
    action: "Open event feed",
  },
  {
    href: "/peers",
    section: "Around campus",
    label: "Peers Map",
    description:
      "A campus map for friends who choose to share their location. This view is still being prepared.",
    action: "Open peers map",
  },
  {
    href: "/forum",
    section: "The noticeboard",
    label: "The Forum",
    description:
      "Browse upcoming and past event notices, check dates and venues, RSVP, and join the conversation.",
    action: "Visit the forum",
  },
  {
    href: "/profile",
    section: "Your account",
    label: "Profile & Settings",
    description:
      "Update your display name, avatar, and bio, then check your contributor verification status.",
    action: "Manage your profile",
  },
] as const;

export function DashboardView() {
  return (
    <div className={PAGE_PAD}>
      <header className="border-b-2 border-ink pb-8">
        <Stamp tone="red" size="sm">
          Reader&apos;s desk
        </Stamp>
        <h1 className="mt-4 font-headline text-4xl font-black leading-[0.95] tracking-[-0.015em] sm:text-5xl">
          Dashboard
        </h1>
        <p className="mt-5 max-w-[62ch] text-lg leading-relaxed text-ink/90">
          Your campus desk for event notices, saved reading, and the details
          that keep your account up to date.
        </p>
      </header>

      <section
        aria-label="Features"
        className="mt-8 grid gap-6 sm:grid-cols-2 xl:gap-7"
      >
        {QUICK_LINKS.map((item) => (
          <div
            key={item.href}
            className="flex min-h-64 flex-col border-2 border-ink bg-newsprint-dim/35 p-6 sm:p-7"
          >
            <p className="font-body text-xs font-bold uppercase tracking-[0.16em] text-stamp">
              {item.section}
            </p>
            <div className="mt-4">
              <h2 className="font-headline text-3xl font-extrabold leading-tight">
                {item.label}
              </h2>
              <p className="mt-3 max-w-[48ch] text-base leading-relaxed text-faded">
                {item.description}
              </p>
            </div>
            <Link
              href={item.href}
              className={`${buttonClass("primary")} mt-auto self-start`}
            >
              {item.action}
            </Link>
          </div>
        ))}
      </section>
    </div>
  );
}

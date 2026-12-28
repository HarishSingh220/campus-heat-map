import type { Metadata } from "next";
import Link from "next/link";

import { HomeAuthActions } from "@/components/HomeAuthActions";
import { Stamp } from "@/components/Stamp";
import {
  buttonClass,
  FACT_LABEL,
  LINK_UNDERLINE,
  PAGE_PAD,
  RULE_DOUBLE,
  STEP_NUMBER,
} from "@/lib/styles";

export const metadata: Metadata = {
  title: { absolute: "The Campus Chronicle" },
};

const STEPS = [
  {
    title: "Get a press pass",
    body: "Create an account with your email and choose the byline you want to appear under.",
  },
  {
    title: "Get verified",
    body: "Only verified contributors can file events, so every notice on the board has a name behind it.",
  },
  {
    title: "Pin the venue",
    body: "Search for the building or drop the pin by hand, then add the host, society and a few lines about what’s on.",
  },
] as const;

const BRIEFS = [
  {
    title: "The Forum",
    body: "Every open call, meeting, market and night out, set like a newspaper notice. Read down the page and find something to turn up to.",
    href: "/forum",
    cta: "Open the noticeboard",
  },
  {
    title: "Pin the venue",
    body: "Each notice carries a pin on the map. Search for the building, then drag the marker to the exact door. No device tracking, ever.",
    href: "/forum/new",
    cta: "File a notice",
  },
  {
    title: "Your desk",
    body: "Your byline, bio and the notices you’ve reacted to, kept in one place and easy to update.",
    href: "/me",
    cta: "Open your desk",
  },
] as const;

export default function HomePage() {
  return (
    <div className={PAGE_PAD}>
      <section
        aria-labelledby="lead-headline"
        className="grid gap-8 lg:grid-cols-[minmax(0,1.62fr)_minmax(0,1fr)] lg:gap-10"
      >
        <div className="min-w-0">
          <div className="flex items-center gap-3">
            <p className="font-body text-xs font-bold uppercase tracking-[0.2em] text-stamp">
              Top story
            </p>
            <span aria-hidden="true" className="h-px flex-1 bg-ink/40" />
          </div>

          <h1
            id="lead-headline"
            className="mt-3 font-headline text-[2.65rem] font-black leading-[0.95] tracking-[-0.02em] text-balance sm:text-6xl lg:text-[4.4rem]"
          >
            What’s on, and where it’s happening.
          </h1>

          <p className="mt-5 max-w-[34ch] font-headline text-xl italic leading-snug text-faded sm:text-2xl">
            The campus noticeboard, kept by the people who show up.
          </p>

          <p className="mt-5 max-w-[62ch] text-[1.06rem] leading-[1.7]">
            The Campus Chronicle is the student desk for everything happening on
            and around campus. Societies and verified contributors file the
            notices — a lecture, a market, a late-night quiz — each one pinned
            to the exact room, hall or corner where it happens.
          </p>
          <p className="mt-3 max-w-[62ch] text-[1.06rem] leading-[1.7]">
            Read the noticeboard, add your name to the comments, or stamp a
            reaction on the events you’re planning to attend. If you’re running
            something, a verified account lets you post it in a couple of
            minutes.
          </p>

          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <Link href="/forum" className={buttonClass("primary")}>
              Read the forum
            </Link>
            <HomeAuthActions variant="hero" />
          </div>
        </div>

        <aside
          aria-labelledby="notices-heading"
          className="min-w-0 border-2 border-ink p-5 sm:p-6 lg:self-start"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2
              id="notices-heading"
              className="font-headline text-2xl font-extrabold leading-none"
            >
              Notices
            </h2>
            <Stamp tone="red" tilt="right">
              Today’s edition
            </Stamp>
          </div>

          <div className={`${RULE_DOUBLE} my-4`} />

          <p className={FACT_LABEL}>How to file a notice</p>
          <ol className="mt-3 space-y-4">
            {STEPS.map((step, index) => (
              <li key={step.title} className="flex gap-3">
                <span className={STEP_NUMBER} aria-hidden="true">
                  {index + 1}
                </span>
                <div className="min-w-0">
                  <h3 className="font-headline text-lg font-bold leading-snug">
                    {step.title}
                  </h3>
                  <p className="mt-0.5 text-[0.95rem] leading-relaxed text-ink/90">
                    {step.body}
                  </p>
                </div>
              </li>
            ))}
          </ol>

          <div className="mt-5">
            <HomeAuthActions variant="status" />
          </div>
        </aside>
      </section>

      <div className={`${RULE_DOUBLE} my-8`} />

      <section aria-label="Inside the edition">
        <div className="grid gap-8 md:grid-cols-3 md:gap-0">
          {BRIEFS.map((brief) => (
            <article
              key={brief.title}
              className="border-t-2 border-ink pt-4 md:border-t-0 md:border-l md:border-ink/30 md:px-6 md:first:border-l-0 md:first:pl-0 md:last:pr-0"
            >
              <h2 className="font-headline text-[1.6rem] font-extrabold leading-tight">
                {brief.title}
              </h2>
              <p className="mt-2 max-w-[42ch] leading-relaxed text-ink/90">
                {brief.body}
              </p>
              <Link
                href={brief.href}
                className={`${LINK_UNDERLINE} mt-3 inline-flex min-h-11 items-center font-bold`}
              >
                {brief.cta}
              </Link>
            </article>
          ))}
        </div>
      </section>

      <div className={`${RULE_DOUBLE} my-8`} />

      <section
        aria-labelledby="privacy-heading"
        className="grid gap-4 border-2 border-ink p-5 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-start sm:gap-6 sm:p-6"
      >
        <Stamp tone="faded" tilt="left">
          Public notice
        </Stamp>
        <div className="min-w-0">
          <h2
            id="privacy-heading"
            className="font-headline text-2xl font-extrabold leading-tight"
          >
            Your location stays yours.
          </h2>
          <p className="mt-2 max-w-[70ch] leading-relaxed text-ink/90">
            Pinning an event only places a marker on the venue; the Chronicle
            never asks your browser for your device location. Reactions and
            comments are tied to your account, and only your display name,
            avatar and verification seal appear beside them.
          </p>
        </div>
      </section>
    </div>
  );
}

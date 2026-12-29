import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

import { FrontPageMotion } from "@/components/FrontPageMotion";
import { HomeAuthActions } from "@/components/HomeAuthActions";
import { PressReveal } from "@/components/PressReveal";
import { Stamp } from "@/components/Stamp";
import { VerifiedSeal } from "@/components/VerifiedSeal";
import {
  buttonClass,
  FACT_LABEL,
  LINK_UNDERLINE,
  REACTION_CHIP_STATIC,
  REACTION_COUNT,
  REACTION_EMOJI,
  RULE_DOUBLE,
} from "@/lib/styles";

export const metadata: Metadata = {
  title: { absolute: "The Campus Chronicle" },
  description:
    "Campus events, friends on the map, and verified student notices — printed in one daily edition.",
};

const RIBBON_TOP = [
  "Every room, quad & hall",
  "Live campus dispatches",
  "Friends on the map",
  "Verified society notices",
] as const;

const RIBBON_BOTTOM = [
  "Ongoing & upcoming feed",
  "No scattered chat threads",
  "Pinned to the right door",
  "One calm daily sheet",
] as const;

const DISPATCH_INDEX = [
  {
    href: "/dashboard",
    title: "Dashboard",
    note: "Front-desk summary of campus activity and shortcuts.",
  },
  {
    href: "/feed",
    title: "Event feed",
    note: "Ongoing and upcoming talks, mixers, screenings and markets.",
  },
  {
    href: "/peers",
    title: "Peers map",
    note: "See where friends are gathered across quads and halls.",
  },
  {
    href: "/forum",
    title: "Noticeboard forum",
    note: "Verified society posts with venue pins, comments and reactions.",
  },
] as const;

const SECTION_PANELS = [
  {
    label: "Section I",
    title: "Dashboard",
    body: "Start from one quiet summary desk linking straight to active events, friends nearby, and recent notices.",
    href: "/dashboard",
    cta: "Open dashboard",
    accent: "bg-newsprint",
  },
  {
    label: "Section II",
    title: "Event feed",
    body: "Follow ongoing and upcoming campus events without hunting through group chats or stale hallway posters.",
    href: "/feed",
    cta: "Open feed",
    accent: "bg-newsprint-dim",
  },
  {
    label: "Section III",
    title: "Peers map",
    body: "Check where your friends are hanging out around libraries, quads and union cafés right from the map.",
    href: "/peers",
    cta: "Open peers",
    accent: "bg-newsprint",
  },
  {
    label: "Section IV",
    title: "Verified forum",
    body: "Societies publish complete dispatches with venue coordinates. Readers react, comment and save posts to their profile.",
    href: "/forum",
    cta: "Read the forum",
    accent: "bg-newsprint-dim",
  },
] as const;

const SPECIMEN_FACTS = [
  {
    title: "Verified authors",
    detail: "Only approved accounts can publish event notices to the board.",
  },
  {
    title: "Hand-pinned venues",
    detail: "Each event stores the exact building pin — never your live GPS.",
  },
  {
    title: "Open responses",
    detail: "Every signed-in student can comment and react with quick emoji.",
  },
] as const;

const VERIFICATION_STEPS = [
  {
    step: "1",
    title: "Pick up a press pass",
    body: "Sign in with email, Google or GitHub in seconds. Your email stays private and is never shown on public notices.",
  },
  {
    step: "2",
    title: "Read, react & comment",
    body: "Every signed-in student can browse notices, add emoji reactions and drop questions or meeting-point notes in the thread.",
  },
  {
    step: "3",
    title: "File verified events",
    body: "Once a society officer or moderator verifies your profile, you can publish notices pinned directly to the right campus door.",
  },
] as const;

export default function HomePage() {
  return (
    <FrontPageMotion>
      <div className="min-w-0 flex-1 overflow-x-clip">
        {/* ===================================================================
            Hero Masthead & Front-Page Title
            =================================================================== */}
        <section
          aria-labelledby="front-page-headline"
          className="px-4 pt-6 pb-10 sm:px-8 sm:pt-8 sm:pb-14"
        >
          <div className="mx-auto max-w-[78rem]">
            <div
              className={`${RULE_DOUBLE} origin-center animate-rule-draw motion-reduce:animate-none`}
              aria-hidden="true"
            />

            <div className="py-4 text-center sm:py-5">
              <p className="animate-ink-rise font-masthead text-[clamp(2.35rem,7.2vw,5.6rem)] leading-[0.95] text-ink motion-reduce:animate-none">
                The Campus Chronicle
              </p>
              <div
                className="mt-3 flex flex-wrap items-center justify-center gap-x-6 gap-y-1 border-y border-ink/35 py-1.5 font-body text-xs text-faded sm:text-[0.82rem]"
                aria-hidden="true"
              >
                <span className="italic">Printed for students</span>
                <span className="font-bold text-ink">Campus Heatmap Edition</span>
                <span className="italic">Verified events &amp; peer maps</span>
              </div>
            </div>

            <div className="mx-auto max-w-5xl pt-4 text-center sm:pt-6">
              <div className="animate-stamp-press inline-block motion-reduce:animate-none">
                <Stamp tone="red" tilt="left">
                  Front page
                </Stamp>
              </div>

              <h1
                id="front-page-headline"
                style={{ animationDelay: "90ms" }}
                className="animate-ink-rise mt-4 font-headline text-[clamp(2.7rem,6.9vw,5.5rem)] font-black leading-[0.95] text-balance text-ink motion-reduce:animate-none"
              >
                Every room, quad, and society on campus.
              </h1>

              <p
                style={{ animationDelay: "180ms" }}
                className="animate-ink-rise mx-auto mt-5 max-w-[56ch] font-body text-[1.06rem] leading-[1.68] text-pretty text-ink/90 sm:text-[1.15rem] motion-reduce:animate-none"
              >
                One daily sheet for what is happening right now, where your peers
                are gathered, and every event notice filed by verified campus
                societies.
              </p>

              <div
                style={{ animationDelay: "260ms" }}
                className="animate-ink-rise mt-6 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center motion-reduce:animate-none"
              >
                <Link href="/dashboard" className={buttonClass("primary")}>
                  Open the dashboard
                </Link>
                <HomeAuthActions variant="hero" />
              </div>
            </div>

            {/* Archival campus etching with subtle scroll parallax */}
            <figure
              style={{ animationDelay: "320ms" }}
              className="animate-print-settle mx-auto mt-9 max-w-6xl motion-reduce:animate-none sm:mt-11"
            >
              <div className="relative aspect-[16/9] overflow-hidden border-2 border-ink bg-newsprint">
                <Image
                  data-parallax-plate
                  src="/hero-campus.jpg"
                  alt="An archival ink-print illustration of a university campus quad with historic buildings, walkways, trees, and students gathering on the lawn"
                  fill
                  priority
                  sizes="(max-width: 1152px) 100vw, 1152px"
                  className="object-cover mix-blend-multiply"
                />
              </div>
              <figcaption className="mt-2.5 flex flex-wrap items-baseline justify-between gap-2 font-body text-xs text-faded sm:text-[0.84rem]">
                <span className="italic">
                  Archival front-page plate: the main quad between lectures.
                </span>
                <span className="tabular-nums">Venue pins placed by hand</span>
              </figcaption>
            </figure>
          </div>
        </section>

        {/* ===================================================================
            Scroll-Scrubbed Opposing Headline Ribbons (Left & Right)
            =================================================================== */}
        <section
          data-ribbon-band
          aria-label="Edition highlights"
          className="overflow-hidden border-y-2 border-ink bg-newsprint-dim/75 py-6 select-none sm:py-8"
        >
          <div className="space-y-2 sm:space-y-3">
            <div
              data-scroll-row="left"
              className="flex w-max items-baseline gap-10 whitespace-nowrap sm:gap-14"
            >
              {[...RIBBON_TOP, ...RIBBON_TOP].map((phrase, index) => (
                <span
                  key={`top-${index}`}
                  aria-hidden={index >= RIBBON_TOP.length || undefined}
                  className={`font-headline text-[clamp(1.9rem,4.5vw,3.45rem)] font-black leading-none ${
                    index % 2 === 1 ? "italic text-stamp" : "text-ink"
                  }`}
                >
                  {phrase}
                </span>
              ))}
            </div>

            <div className="h-px w-full bg-ink/25" aria-hidden="true" />

            <div
              data-scroll-row="right"
              className="flex w-max items-baseline gap-10 whitespace-nowrap sm:gap-14"
            >
              {[...RIBBON_BOTTOM, ...RIBBON_BOTTOM].map((phrase, index) => (
                <span
                  key={`bot-${index}`}
                  aria-hidden={index >= RIBBON_BOTTOM.length || undefined}
                  className={`font-headline text-[clamp(1.65rem,3.8vw,2.9rem)] font-bold leading-none ${
                    index % 2 === 0 ? "italic text-faded" : "text-ink"
                  }`}
                >
                  {phrase}
                </span>
              ))}
            </div>
          </div>
        </section>

        {/* ===================================================================
            Sticky Lead Story + Index Ledger (compositor-only hover motion)
            =================================================================== */}
        <section
          aria-labelledby="lead-story-heading"
          className="px-4 py-14 sm:px-8 sm:py-20"
        >
          <div className="mx-auto grid max-w-[78rem] gap-10 lg:grid-cols-12 lg:items-start lg:gap-14">
            <div className="lg:sticky lg:top-24 lg:col-span-5">
              <PressReveal>
                <Stamp tone="ink" size="sm">
                  Lead note
                </Stamp>
                <h2
                  id="lead-story-heading"
                  className="mt-4 font-headline text-[clamp(2rem,4vw,3.15rem)] font-black leading-[1.03] text-balance text-ink"
                >
                  Built to replace scattered posters and buried chat threads.
                </h2>
                <p className="mt-5 max-w-[46ch] text-[1.04rem] leading-[1.75] text-pretty text-ink/90">
                  Campus life moves fast across buildings, courtyards and union
                  rooms. The Campus Chronicle gathers those moments into one calm
                  broadsheet — browse ongoing events in the feed, keep up with
                  friends on the peers map, and read verified dispatches without
                  noise.
                </p>
                <div className="mt-7 max-w-md">
                  <HomeAuthActions variant="status" />
                </div>
              </PressReveal>
            </div>

            <div className="lg:col-span-7">
              <div className="border-t-2 border-ink">
                {DISPATCH_INDEX.map((entry, index) => (
                  <PressReveal key={entry.href} delayMs={index * 70}>
                    <Link
                      href={entry.href}
                      className="group flex flex-col justify-between gap-4 border-b border-ink/40 py-6 no-underline transition-colors duration-150 hover:bg-newsprint-dim/55 sm:flex-row sm:items-center sm:px-3 sm:py-8"
                    >
                      <div className="min-w-0 transition-transform duration-150 ease-out group-hover:translate-x-1.5 motion-reduce:transition-none">
                        <h3 className="font-headline text-2xl font-black leading-tight text-balance text-ink transition-colors duration-150 group-hover:text-stamp sm:text-3xl">
                          {entry.title}
                        </h3>
                        <p className="mt-1.5 max-w-[46ch] text-[0.98rem] leading-relaxed text-pretty text-faded">
                          {entry.note}
                        </p>
                      </div>
                      <span className="inline-flex min-h-11 shrink-0 items-center self-start border-2 border-ink px-4 py-2 font-body text-sm font-bold text-ink transition-[background-color,color,transform] duration-150 ease-out group-hover:-translate-y-0.5 group-hover:bg-stamp group-hover:text-newsprint sm:self-center">
                        Open
                      </span>
                    </Link>
                  </PressReveal>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* ===================================================================
            Horizontal Scrolling Edition Reel (Pinned on desktop, swipe on mobile)
            =================================================================== */}
        <section
          data-hscroll-section
          aria-labelledby="sections-reel-heading"
          className="overflow-hidden border-t-2 border-ink bg-newsprint py-12 desk:py-16"
        >
          <div className="mx-auto mb-6 flex max-w-[78rem] flex-wrap items-end justify-between gap-4 px-4 sm:px-8">
            <div>
              <p className="font-body text-xs font-bold text-stamp">
                Inside the paper
              </p>
              <h2
                id="sections-reel-heading"
                className="mt-1.5 font-headline text-[clamp(2rem,4vw,3.1rem)] font-black leading-[1.03] text-balance text-ink"
              >
                Flip across every section.
              </h2>
            </div>
            <p className="text-sm italic text-faded">
              <span className="hidden desk:inline">
                Scroll down to turn the pages horizontally
              </span>
              <span className="desk:hidden">Swipe sideways to browse</span>
            </p>
          </div>

          <div className="mx-auto mb-6 hidden max-w-[78rem] px-8 desk:block">
            <div className="h-[2px] w-full bg-ink/15">
              <div
                data-hscroll-progress
                className="h-full w-full origin-left scale-x-0 bg-stamp"
              />
            </div>
          </div>

          <div className="overflow-x-auto px-4 pb-2 snap-x snap-mandatory sm:px-8 desk:overflow-visible desk:pb-0">
            <div data-hscroll-track className="flex w-max gap-5 sm:gap-6">
              {SECTION_PANELS.map((panel) => (
                <article
                  key={panel.href}
                  className={`group flex w-[82vw] max-w-[27rem] shrink-0 snap-start flex-col justify-between border-2 border-ink p-6 transition-transform duration-200 ease-out hover:-translate-y-1 motion-reduce:transition-none sm:w-[29rem] sm:max-w-none sm:p-8 desk:w-[32rem] ${panel.accent}`}
                >
                  <div>
                    <div className="flex items-center justify-between border-b border-ink/30 pb-3">
                      <span className="font-body text-xs font-bold text-stamp">
                        {panel.label}
                      </span>
                      <span
                        className="size-2.5 bg-ink transition-transform duration-200 ease-out group-hover:rotate-45 group-hover:bg-stamp"
                        aria-hidden="true"
                      />
                    </div>
                    <h3 className="mt-5 font-headline text-3xl font-black leading-[1.03] text-balance text-ink sm:text-4xl">
                      {panel.title}
                    </h3>
                    <p className="mt-4 max-w-[38ch] text-[1.02rem] leading-[1.7] text-pretty text-ink/90">
                      {panel.body}
                    </p>
                  </div>

                  <div className="mt-8 border-t border-ink/30 pt-4">
                    <Link
                      href={panel.href}
                      className={`${LINK_UNDERLINE} inline-flex min-h-11 items-center font-body text-sm font-bold text-ink transition-colors duration-150 group-hover:text-stamp`}
                    >
                      {panel.cta}
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* ===================================================================
            Notice Specimen Band — Dark-ink contrast pullout
            =================================================================== */}
        <section
          aria-labelledby="specimen-heading"
          className="border-y-2 border-ink bg-ink px-4 py-14 text-newsprint sm:px-8 sm:py-20"
        >
          <div className="mx-auto grid max-w-[78rem] gap-10 lg:grid-cols-12 lg:items-center lg:gap-12">
            <PressReveal className="lg:col-span-5">
              <span className="inline-flex items-center border-2 border-newsprint/70 px-2.5 py-0.5 font-body text-xs font-bold text-newsprint">
                Sample notice
              </span>
              <h2
                id="specimen-heading"
                className="mt-4 font-headline text-[clamp(1.9rem,3.6vw,2.75rem)] font-black leading-[1.05] text-balance text-newsprint"
              >
                Every event reads like a proper dispatch.
              </h2>

              <dl className="mt-6 space-y-3 border-t border-newsprint/25 pt-5">
                {SPECIMEN_FACTS.map((fact) => (
                  <div key={fact.title}>
                    <dt className="font-headline text-base font-bold text-newsprint">
                      {fact.title}
                    </dt>
                    <dd className="text-sm leading-relaxed text-pretty text-newsprint/80">
                      {fact.detail}
                    </dd>
                  </div>
                ))}
              </dl>

              <div className="mt-7">
                <Link
                  href="/forum"
                  className="inline-flex min-h-11 items-center justify-center border-2 border-newsprint bg-newsprint px-5 py-2.5 font-body text-base font-bold text-ink transition-colors duration-150 hover:border-stamp hover:bg-stamp hover:text-newsprint"
                >
                  Browse the noticeboard
                </Link>
              </div>
            </PressReveal>

            <div className="lg:col-span-7">
              <article
                data-specimen-card
                className="border-2 border-newsprint bg-newsprint p-5 text-ink shadow-[8px_8px_0_rgba(143,36,24,0.65)] transition-transform duration-200 ease-out hover:-translate-y-1 motion-reduce:transition-none sm:p-7"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink/30 pb-3">
                  <span className="font-body text-xs font-bold text-stamp">
                    Film Society (sample layout)
                  </span>
                  <VerifiedSeal />
                </div>

                <h3 className="mt-3 font-headline text-2xl font-black leading-[1.05] text-balance sm:text-3xl">
                  Outdoor Courtyard Screening: Autumn Short Films
                </h3>

                <p className="mt-3 max-w-[58ch] leading-relaxed text-pretty text-ink/90">
                  Student-directed shorts projected on the South Quad wall right
                  after dusk. Bring a jacket and a flask; chairs are stacked by
                  the West Archway entrance.
                </p>

                <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-ink/30 pt-4 text-sm sm:grid-cols-3">
                  <div>
                    <dt className={FACT_LABEL}>Host</dt>
                    <dd className="mt-0.5 font-bold">Student Cinema Desk</dd>
                  </div>
                  <div>
                    <dt className={FACT_LABEL}>Venue</dt>
                    <dd className="mt-0.5 font-bold">South Quad Lawn</dd>
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <dt className={FACT_LABEL}>Pin</dt>
                    <dd className="mt-0.5 tabular-nums text-faded">
                      51.52460° N, 0.13400° W
                    </dd>
                  </div>
                </dl>

                <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-ink/30 pt-4">
                  <span className={REACTION_CHIP_STATIC}>
                    <span aria-hidden="true" className={REACTION_EMOJI}>
                      🔥
                    </span>
                    <span className={REACTION_COUNT}>14</span>
                  </span>
                  <span className={REACTION_CHIP_STATIC}>
                    <span aria-hidden="true" className={REACTION_EMOJI}>
                      🎉
                    </span>
                    <span className={REACTION_COUNT}>9</span>
                  </span>
                  <span className={REACTION_CHIP_STATIC}>
                    <span aria-hidden="true" className={REACTION_EMOJI}>
                      👀
                    </span>
                    <span className={REACTION_COUNT}>6</span>
                  </span>
                  <span className="ml-auto text-xs italic text-faded">
                    Illustrative specimen
                  </span>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* ===================================================================
            Sequential 3-Step Verification Ledger
            =================================================================== */}
        <section
          aria-labelledby="how-it-works-heading"
          className="px-4 py-12 sm:px-8 sm:py-16"
        >
          <div className="mx-auto max-w-[78rem]">
            <PressReveal>
              <h2
                id="how-it-works-heading"
                className="font-headline text-[clamp(1.9rem,3.6vw,2.75rem)] font-black leading-[1.05] text-balance text-ink"
              >
                How the edition stays reliable
              </h2>
            </PressReveal>

            <ol className="mt-8 grid gap-6 border-t-2 border-ink pt-7 md:grid-cols-3 md:gap-8">
              {VERIFICATION_STEPS.map((item, index) => (
                <li key={item.step}>
                  <PressReveal delayMs={index * 80} className="flex flex-col gap-3">
                    <span className="inline-flex size-9 items-center justify-center border-2 border-ink font-headline text-base font-extrabold leading-none text-ink tabular-nums">
                      {item.step}
                    </span>
                    <h3 className="font-headline text-xl font-extrabold leading-snug text-balance text-ink">
                      {item.title}
                    </h3>
                    <p className="max-w-[38ch] text-[0.98rem] leading-[1.68] text-pretty text-ink/90">
                      {item.body}
                    </p>
                  </PressReveal>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* ===================================================================
            Closing Callout
            =================================================================== */}
        <section
          aria-labelledby="closing-heading"
          className="border-t-2 border-ink bg-newsprint-dim/60 px-4 py-14 text-center sm:px-8 sm:py-20"
        >
          <PressReveal className="mx-auto max-w-2xl">
            <div
              className={`${RULE_DOUBLE} mx-auto mb-7 max-w-xs`}
              aria-hidden="true"
            />
            <h2
              id="closing-heading"
              className="font-headline text-[clamp(2rem,4.5vw,3.4rem)] font-black leading-[1.03] text-balance text-ink"
            >
              Step inside today&apos;s edition.
            </h2>
            <p className="mx-auto mt-4 max-w-[46ch] text-[1.05rem] leading-relaxed text-pretty text-ink/90">
              Open the dashboard to explore events, peers and campus notices from
              one desk.
            </p>
            <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
              <Link href="/dashboard" className={buttonClass("primary")}>
                Go to dashboard
              </Link>
              <Link href="/sign-up" className={buttonClass("outline")}>
                Create an account
              </Link>
            </div>
          </PressReveal>
        </section>
      </div>
    </FrontPageMotion>
  );
}

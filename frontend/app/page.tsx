import type { Metadata } from "next";
import Link from "next/link";

import { FrontPageMotion } from "@/components/FrontPageMotion";
import { HomeAuthActions } from "@/components/HomeAuthActions";
import { PressReveal } from "@/components/PressReveal";
import { Stamp } from "@/components/Stamp";
import { buttonClass, LINK_UNDERLINE, RULE_DOUBLE } from "@/lib/styles";

export const metadata: Metadata = {
  title: { absolute: "The Campus Chronicle" },
  description:
    "Explore the NSUT Dwarka campus map, follow student events, and read verified society notices in one campus edition.",
};

const EDITION_ROUTES = [
  {
    href: "/dashboard",
    title: "The desk",
    note: "A starting point for the latest campus activity.",
  },
  {
    href: "/feed",
    title: "Events",
    note: "Ongoing and upcoming campus gatherings.",
  },
  {
    href: "/peers",
    title: "Peers",
    note: "A map for finding friends around campus.",
  },
  {
    href: "/forum",
    title: "Society notices",
    note: "Verified posts, questions and replies.",
  },
] as const;

const MAP_NOTES = [
  {
    title: "Find a place",
    body: "Search by building name or campus grid square.",
  },
  {
    title: "Change your view",
    body: "Move between the raised campus and a top down map.",
  },
  {
    title: "Read the grid",
    body: "Show building names and the navigation squares when useful.",
  },
] as const;

const TAGLINE_LINES = [
  "Campus life",
  "is easier to find",
  "when places lead the story.",
] as const;

const STEPS = [
  {
    title: "Find your bearings",
    body: "Search the campus map by building or grid square, then choose the view that helps.",
  },
  {
    title: "See what is happening",
    body: "Browse ongoing and upcoming events in the campus feed.",
  },
  {
    title: "Read the notice",
    body: "Society posts bring venue details, replies and reactions together.",
  },
] as const;

const EDITION_SPREADS = [
  {
    kind: "map",
    eyebrow: "Place",
    title: "Start with where.",
    body: "Search campus buildings and grid squares in the live 3D map.",
    href: "/nsut-3d-map/index.html",
    action: "Open the campus map",
  },
  {
    kind: "events",
    eyebrow: "What is happening",
    title: "Catch the day as it moves.",
    body: "See ongoing and upcoming gatherings in one campus feed.",
    href: "/feed",
    action: "Read the event feed",
  },
  {
    kind: "notices",
    eyebrow: "Filed by societies",
    title: "Read the notice in context.",
    body: "Verified society posts bring venue details and conversation together.",
    href: "/forum",
    action: "Open society notices",
  },
] as const;

type SpreadKind = (typeof EDITION_SPREADS)[number]["kind"];

function SpreadIllustration({ kind }: { kind: SpreadKind }) {
  if (kind === "map") {
    return (
      <div
        aria-hidden="true"
        className="relative flex min-h-64 items-center justify-center border-2 border-ink bg-newsprint-dim p-6"
      >
        <svg viewBox="0 0 360 240" className="h-full w-full max-w-lg">
          <g fill="none" stroke="#1d1a15" strokeWidth="2">
            <path d="M20 48h320M20 96h320M20 144h320M20 192h320" />
            <path d="M60 20v200M120 20v200M180 20v200M240 20v200M300 20v200" />
            <path d="M20 208 98 162l58 18 92-92 92-32" stroke="#8f2418" strokeWidth="5" />
          </g>
          <g fill="#d9cfb6" stroke="#1d1a15" strokeWidth="2">
            <rect x="76" y="60" width="32" height="22" />
            <rect x="136" y="108" width="32" height="22" />
            <rect x="196" y="156" width="32" height="22" />
            <rect x="256" y="60" width="32" height="22" />
          </g>
          <circle cx="248" cy="88" r="10" fill="#8f2418" stroke="#e8dfc8" strokeWidth="4" />
        </svg>
        <span className="absolute bottom-3 right-3 bg-newsprint px-2 py-1 text-xs font-bold uppercase tracking-[0.1em] text-faded">
          Campus map
        </span>
      </div>
    );
  }

  if (kind === "events") {
    return (
      <div aria-hidden="true" className="flex min-h-64 flex-col justify-center">
        <div className="border-y-2 border-ink">
          <div className="flex items-center gap-4 border-b border-ink/35 py-5">
            <span className="size-3 shrink-0 bg-stamp" />
            <span className="font-headline text-2xl font-semibold text-ink">
              Ongoing
            </span>
            <span className="ml-auto h-px flex-1 bg-ink/30" />
            <span className="text-xs font-bold uppercase tracking-[0.1em] text-faded">
              Now
            </span>
          </div>
          <div className="flex items-center gap-4 py-5">
            <span className="size-3 shrink-0 border-2 border-ink" />
            <span className="font-headline text-2xl font-semibold text-ink">
              Upcoming
            </span>
            <span className="ml-auto h-px flex-1 bg-ink/30" />
            <span className="text-xs font-bold uppercase tracking-[0.1em] text-faded">
              Next
            </span>
          </div>
        </div>
        <p className="mt-4 text-sm leading-5 text-faded">
          One feed, moving with the day.
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-64 border-2 border-ink bg-newsprint p-5 shadow-primary sm:p-7">
      <div className="flex items-center justify-between gap-4 border-b border-ink/35 pb-3">
        <span className="text-xs font-bold uppercase tracking-[0.1em] text-faded">
          Society notice
        </span>
        <span className="border-2 border-stamp px-2 py-1 text-xs font-bold uppercase tracking-[0.1em] text-stamp">
          Verified
        </span>
      </div>
      <p className="mt-5 font-headline text-2xl font-semibold leading-tight text-ink sm:text-3xl">
        Details that travel with the notice.
      </p>
      <div className="mt-5 grid grid-cols-2 gap-3 border-t border-ink/30 pt-4 text-sm">
        <span className="text-faded">Venue details</span>
        <span className="text-right font-bold text-ink">Replies and reactions</span>
      </div>
    </div>
  );
}

export default function HomePage() {
  return (
    <FrontPageMotion>
      <div className="min-w-0 flex-1 overflow-x-clip">
        <section
          aria-labelledby="front-page-headline"
          className="px-4 pt-6 pb-10 sm:px-8 sm:pt-8 sm:pb-14"
        >
          <div className="mx-auto max-w-5xl">
            <div className={`${RULE_DOUBLE}`} aria-hidden="true" />

            <div className="border-b border-ink/45 py-3 text-center">
              <p className="font-masthead text-4xl leading-none text-ink sm:text-5xl">
                The Campus Chronicle
              </p>
              <div className="mt-3 flex flex-wrap justify-center gap-x-6 gap-y-1 border-y border-ink/30 py-1.5 text-xs font-bold uppercase tracking-[0.1em] text-faded">
                <span>NSUT Dwarka</span>
                <span>Campus edition</span>
                <span>Map · Events · Notices</span>
              </div>
            </div>

            <div className="pt-8 text-center sm:pt-10">
              <PressReveal className="mx-auto max-w-4xl">
                <Stamp tone="red" tilt="left">
                  The campus, in full view
                </Stamp>
                <h1
                  id="front-page-headline"
                  className="mx-auto mt-5 max-w-4xl font-headline text-5xl font-semibold leading-[1.02] tracking-tight text-balance text-ink sm:text-6xl"
                >
                  Know what&apos;s happening. Know where.
                </h1>
                <p className="mx-auto mt-5 max-w-2xl text-base leading-7 text-pretty text-ink/90">
                  Follow campus events and society notices, then see where
                  they belong on the NSUT Dwarka map.
                </p>
              </PressReveal>
            </div>

            <figure
              id="campus-map"
              className="mt-8 min-w-0 sm:mt-10"
            >
              <div className="overflow-hidden border-2 border-ink bg-newsprint-dim shadow-primary">
                <iframe
                  src="/nsut-3d-map/index.html"
                  title="Interactive 3D map of the NSUT Dwarka campus"
                  loading="eager"
                  className="block h-[24rem] w-full bg-newsprint-dim sm:h-[30rem] lg:h-[34rem]"
                />
              </div>
            </figure>
            <div className="mt-6 flex justify-center">
              <a
                href="/nsut-3d-map/index.html"
                className={buttonClass("primary")}
              >
                Explore the full map
              </a>
            </div>
          </div>
        </section>

        <section
          data-ribbon-band
          aria-label="Inside this edition"
          className="overflow-hidden border-y-2 border-ink bg-newsprint-dim/75 py-5 select-none sm:py-6"
        >
          <div className="space-y-2">
            <div
              data-scroll-row="left"
              className="flex w-max items-center gap-10 whitespace-nowrap sm:gap-14"
            >
              {["Buildings", "Gatherings", "Campus notices", "Friends"].map(
                (label, index) => (
                  <span
                    key={label}
                    className={`font-headline text-3xl font-semibold leading-none sm:text-4xl ${
                      index % 2 === 1 ? "text-stamp" : "text-ink"
                    }`}
                  >
                    {label}
                  </span>
                ),
              )}
              {["Buildings", "Gatherings", "Campus notices", "Friends"].map(
                (label) => (
                  <span
                    key={`repeat-${label}`}
                    aria-hidden="true"
                    className="font-headline text-3xl font-semibold leading-none text-ink sm:text-4xl"
                  >
                    {label}
                  </span>
                ),
              )}
            </div>
            <div className="h-px w-full bg-ink/25" aria-hidden="true" />
            <div
              data-scroll-row="right"
              className="flex w-max items-center gap-10 whitespace-nowrap sm:gap-14"
            >
              {[
                "One campus map",
                "One event feed",
                "Notices by societies",
                "Room to look around",
              ].map((label, index) => (
                <span
                  key={label}
                  className={`font-headline text-2xl font-medium leading-none sm:text-3xl ${
                    index % 2 === 0 ? "text-faded" : "text-ink"
                  }`}
                >
                  {label}
                </span>
              ))}
              {[
                "One campus map",
                "One event feed",
                "Notices by societies",
                "Room to look around",
              ].map((label) => (
                <span
                  key={`repeat-${label}`}
                  aria-hidden="true"
                  className="font-headline text-2xl font-medium leading-none text-ink sm:text-3xl"
                >
                  {label}
                </span>
              ))}
            </div>
          </div>
        </section>

        <section
          aria-labelledby="edition-promise"
          className="px-4 py-16 sm:px-8 sm:py-24"
        >
          <PressReveal className="mx-auto max-w-5xl">
            <p className="mb-5 text-xs font-bold uppercase tracking-[0.12em] text-stamp">
              A clearer view of campus life
            </p>
            <h2
              id="edition-promise"
              className="font-headline text-4xl font-semibold leading-tight tracking-tight text-balance text-ink sm:text-5xl"
            >
              {TAGLINE_LINES.map((line, lineIndex) => (
                <span key={line} className="block">
                  {line.split(" ").map((word, wordIndex) => {
                    const index = TAGLINE_LINES.slice(0, lineIndex)
                      .join(" ")
                      .split(" ").length + wordIndex;
                    return (
                      <span key={`${line}-${word}`} className="inline">
                        <span
                          data-word-reveal
                          style={{
                            transitionDelay: `${Math.min(index * 45, 360)}ms`,
                          }}
                        >
                          {word}
                        </span>
                        {wordIndex < line.split(" ").length - 1 ? " " : ""}
                      </span>
                    );
                  })}
                </span>
              ))}
            </h2>
          </PressReveal>
        </section>

        <section
          data-edition-scroll
          aria-labelledby="edition-scroll-heading"
          className="overflow-hidden border-y-2 border-ink bg-desk px-4 py-12 text-newsprint sm:px-8 sm:py-16"
        >
          <div className="mx-auto max-w-5xl">
            <header className="mb-6 flex flex-wrap items-end justify-between gap-4 sm:mb-8">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.12em] text-newsprint/70">
                  The campus, in motion
                </p>
                <h2
                  id="edition-scroll-heading"
                  className="mt-2 font-headline text-3xl font-semibold leading-tight tracking-tight text-balance text-newsprint sm:text-4xl"
                >
                  Follow the story across the map.
                </h2>
              </div>
              <p className="text-sm text-newsprint/80">
                <span className="hidden desk:inline">
                  Scroll to move through the edition
                </span>
                <span className="desk:hidden">Swipe to move through the edition</span>
              </p>
            </header>

            <div className="mb-5 h-[2px] bg-newsprint/25" aria-hidden="true">
              <div
                data-edition-progress
                className="h-full w-full origin-left scale-x-0 bg-stamp"
              />
            </div>

            <div
              data-edition-viewport
              role="region"
              aria-label="Campus map, event feed and society notice features"
              tabIndex={0}
              className="edition-horizontal-viewport overflow-x-auto snap-x snap-mandatory focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-newsprint"
            >
              <div data-edition-track className="flex w-max gap-4 sm:gap-5">
                {EDITION_SPREADS.map((spread) => (
                  <article
                    key={spread.kind}
                    className="grid min-h-[30rem] w-[calc(100vw-3rem)] max-w-[28rem] shrink-0 snap-start grid-rows-[auto_1fr] border-2 border-ink bg-newsprint p-5 text-ink shadow-desk sm:min-h-[28rem] sm:w-[min(78vw,34rem)] sm:p-7 desk:min-h-[26rem] desk:w-[min(86vw,58rem)] desk:max-w-none desk:grid-cols-2 desk:grid-rows-1 desk:items-center desk:gap-8 desk:p-9"
                  >
                    <div className="flex flex-col items-start">
                      <p className="text-xs font-bold uppercase tracking-[0.12em] text-stamp">
                        {spread.eyebrow}
                      </p>
                      <h3 className="mt-4 max-w-md font-headline text-3xl font-semibold leading-tight tracking-tight text-balance text-ink sm:text-4xl">
                        {spread.title}
                      </h3>
                      <p className="mt-4 max-w-[38ch] text-base leading-6 text-pretty text-faded">
                        {spread.body}
                      </p>
                      {spread.kind === "map" ? (
                        <a
                          href={spread.href}
                          className={`${LINK_UNDERLINE} mt-6 inline-flex min-h-11 items-center font-bold text-ink`}
                        >
                          {spread.action}
                        </a>
                      ) : (
                        <Link
                          href={spread.href}
                          className={`${LINK_UNDERLINE} mt-6 inline-flex min-h-11 items-center font-bold text-ink`}
                        >
                          {spread.action}
                        </Link>
                      )}
                    </div>
                    <div className="mt-6 desk:mt-0">
                      <SpreadIllustration kind={spread.kind} />
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section
          aria-labelledby="map-notes-heading"
          className="border-y-2 border-ink px-4 py-12 sm:px-8 sm:py-16"
        >
          <div className="mx-auto grid max-w-5xl gap-8 desk:grid-cols-12 desk:gap-12">
            <PressReveal className="desk:col-span-4">
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-stamp">
                Field guide
              </p>
              <h2
                id="map-notes-heading"
                className="mt-3 font-headline text-3xl font-semibold leading-tight tracking-tight text-balance text-ink sm:text-4xl"
              >
                Take the map at your own pace.
              </h2>
            </PressReveal>
            <div className="desk:col-span-8">
              <div className="border-t-2 border-ink">
                {MAP_NOTES.map((note, index) => (
                  <PressReveal key={note.title} delayMs={index * 65}>
                    <article className="grid gap-2 border-b border-ink/40 py-5 sm:grid-cols-[minmax(8rem,0.7fr)_1.3fr] sm:gap-6 sm:py-6">
                      <h3 className="font-headline text-xl font-semibold text-ink">
                        {note.title}
                      </h3>
                      <p className="max-w-[48ch] text-base leading-6 text-pretty text-faded">
                        {note.body}
                      </p>
                    </article>
                  </PressReveal>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section
          aria-labelledby="index-heading"
          className="px-4 py-14 sm:px-8 sm:py-20"
        >
          <div className="mx-auto grid max-w-5xl gap-8 desk:grid-cols-12 desk:gap-12">
            <PressReveal className="desk:col-span-4">
              <div className="mb-4 flex items-center gap-3">
                <span className="size-2 bg-stamp" aria-hidden="true" />
                <p className="text-xs font-bold uppercase tracking-[0.12em] text-faded">
                  Contents
                </p>
              </div>
              <h2
                id="index-heading"
                className="mt-4 font-headline text-3xl font-semibold leading-tight tracking-tight text-balance text-ink sm:text-4xl"
              >
                Follow the story to its source.
              </h2>
              <p className="mt-4 max-w-[42ch] text-base leading-6 text-pretty text-faded">
                Start with the map, then open the desk that fits what you came
                to find.
              </p>
            </PressReveal>

            <div className="desk:col-span-8">
              <div className="border-t-2 border-ink">
                {EDITION_ROUTES.map((route, index) => (
                  <PressReveal key={route.href} delayMs={index * 60}>
                    <Link
                      href={route.href}
                      className="group flex min-h-20 flex-col justify-center gap-1 border-b border-ink/40 py-4 no-underline transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-newsprint-dim/55 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-3"
                    >
                      <div className="min-w-0">
                        <h3 className="font-headline text-2xl font-semibold leading-tight text-ink transition-colors duration-300 group-hover:text-stamp">
                          {route.title}
                        </h3>
                        <p className="mt-1 text-sm leading-5 text-faded">
                          {route.note}
                        </p>
                      </div>
                      <span className="shrink-0 text-sm font-bold text-ink transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-x-1 group-hover:text-stamp">
                        Open section
                      </span>
                    </Link>
                  </PressReveal>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section
          aria-labelledby="privacy-heading"
          className="border-y-2 border-ink bg-ink px-4 py-12 text-newsprint sm:px-8 sm:py-16"
        >
          <PressReveal className="mx-auto grid max-w-5xl gap-8 desk:grid-cols-12 desk:items-center desk:gap-12">
            <div className="desk:col-span-4">
              <Stamp tone="red" size="sm">
                Public notice
              </Stamp>
            </div>
            <div className="desk:col-span-8">
              <h2
                id="privacy-heading"
                className="font-headline text-3xl font-semibold leading-tight tracking-tight text-balance sm:text-4xl"
              >
                Event pins mark places, not your live location.
              </h2>
              <p className="mt-4 max-w-[58ch] text-base leading-6 text-pretty text-newsprint/85">
                A notice points to its venue on campus. It does not attach your
                live GPS position to a public post.
              </p>
            </div>
          </PressReveal>
        </section>

        <section
          aria-labelledby="how-heading"
          className="px-4 py-14 sm:px-8 sm:py-20"
        >
          <div className="mx-auto max-w-5xl">
            <PressReveal className="max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-stamp">
                From map to notice
              </p>
              <h2
                id="how-heading"
                className="mt-3 font-headline text-3xl font-semibold leading-tight tracking-tight text-balance text-ink sm:text-4xl"
              >
                A few steps into the day.
              </h2>
            </PressReveal>

            <ol className="mt-8 grid gap-7 border-t-2 border-ink pt-6 md:grid-cols-3 md:gap-9">
              {STEPS.map((step, index) => (
                <li key={step.title} className="list-none">
                  <PressReveal delayMs={index * 75}>
                    <p className="font-masthead text-3xl leading-none text-stamp">
                      {["First", "Next", "Then"][index]}
                    </p>
                    <h3 className="mt-4 font-headline text-xl font-semibold text-ink">
                      {step.title}
                    </h3>
                    <p className="mt-2 max-w-[38ch] text-sm leading-6 text-pretty text-faded">
                      {step.body}
                    </p>
                  </PressReveal>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section
          aria-labelledby="closing-heading"
          className="border-t-2 border-ink bg-newsprint-dim/60 px-4 py-14 text-center sm:px-8 sm:py-20"
        >
          <PressReveal className="mx-auto max-w-3xl">
            <div
              className={`${RULE_DOUBLE} mx-auto mb-7 max-w-xs`}
              aria-hidden="true"
            />
            <h2
              id="closing-heading"
              className="font-headline text-4xl font-semibold leading-tight tracking-tight text-balance text-ink sm:text-5xl"
            >
              The campus is already in motion.
            </h2>
            <p className="mx-auto mt-4 max-w-[46ch] text-base leading-6 text-pretty text-ink/90">
              Open the desk to follow events, notices and places across NSUT
              Dwarka.
            </p>
            <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
              <Link href="/dashboard" className={buttonClass("primary")}>
                Open the campus desk
              </Link>
              <Link href="/sign-up" className={buttonClass("outline")}>
                Get a press pass
              </Link>
            </div>
            <div className="mx-auto mt-6 max-w-sm text-left">
              <HomeAuthActions variant="status" />
            </div>
          </PressReveal>
        </section>
      </div>
    </FrontPageMotion>
  );
}

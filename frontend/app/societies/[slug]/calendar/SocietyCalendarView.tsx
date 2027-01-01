"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { useAuth } from "@/components/AuthProvider";
import {
  EmptyPanel,
  ErrorPanel,
  LoadingPanel,
  PermissionPanel,
  SignInNotice,
  SkeletonLines,
  StaleNotice,
} from "@/components/Feedback";
import { Stamp } from "@/components/Stamp";
import { TopicStatusStamp } from "@/components/TopicStatusStamp";
import { VerifiedSeal } from "@/components/VerifiedSeal";
import { getSociety, isAbortError, toApiError, type ApiError } from "@/lib/api";
import {
  formatClock,
  getEventTiming,
  pluralize,
} from "@/lib/format";
import {
  buttonClass,
  LINK_UNDERLINE,
  PAGE_PAD,
} from "@/lib/styles";
import type { SocietyDetailResponse, Topic } from "@/lib/types";
import { useCurrentPath } from "@/lib/use-current-path";

import { SocietyCalendarDownload } from "../SocietyTools";

interface CalendarState {
  status: "loading" | "ready" | "error";
  detail: SocietyDetailResponse | null;
  error: ApiError | null;
  loadedAt: number | null;
  staleError: ApiError | null;
  refreshing: boolean;
}

const INITIAL_STATE: CalendarState = {
  status: "loading",
  detail: null,
  error: null,
  loadedAt: null,
  staleError: null,
  refreshing: false,
};

function CalendarSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="mt-6 border-2 border-ink p-5"
    >
      <span className="sr-only">Loading this society’s calendar…</span>
      <SkeletonLines count={5} />
    </div>
  );
}

function CalendarMasthead({
  signedIn,
  societyName,
}: {
  signedIn: boolean;
  societyName?: string;
}) {
  return (
    <header className="border-b-2 border-ink pb-6">
      <div className="flex flex-wrap items-center gap-2">
        <Stamp tone="ink" size="sm">
          Society calendar
        </Stamp>
        {!signedIn ? (
          <Stamp tone="faded" size="sm">
            Signed out
          </Stamp>
        ) : null}
      </div>
      <h1 className="mt-3 font-headline text-4xl font-black leading-[0.95] tracking-[-0.015em] sm:text-5xl">
        {societyName ?? "Society calendar"}
      </h1>
      <p className="mt-3 max-w-[58ch] text-[1.05rem] leading-relaxed text-ink/90">
        Every upcoming event from this society — including co-hosted nights —
        grouped by month. Download the feed to keep them in your own calendar.
      </p>
    </header>
  );
}

function groupByMonth(topics: Topic[]): { key: string; events: Topic[] }[] {
  const groups: { key: string; events: Topic[] }[] = [];
  const index = new Map<string, (typeof groups)[number]>();
  for (const topic of topics) {
    const timing = getEventTiming(
      topic.starts_at,
      topic.ends_at,
      topic.all_day,
      topic.timezone,
    );
    const key =
      timing.valid && timing.startMonth
        ? `${timing.startMonth} ${timing.startYear}`
        : "Date to be confirmed";
    let group = index.get(key);
    if (!group) {
      group = { key, events: [] };
      index.set(key, group);
      groups.push(group);
    }
    group.events.push(topic);
  }
  return groups;
}

function CalendarEventRow({ topic }: { topic: Topic }) {
  const timing = getEventTiming(
    topic.starts_at,
    topic.ends_at,
    topic.all_day,
    topic.timezone,
  );
  const status = topic.status ?? "published";
  const cohosts = topic.cohosts ?? [];

  return (
    <li className="flex flex-wrap items-start gap-4 py-4">
      <div
        aria-hidden="true"
        className="flex w-14 shrink-0 flex-col items-center border-2 border-ink bg-newsprint-dim px-1 py-1.5 text-center"
      >
        <span className="font-body text-[0.62rem] font-bold uppercase tracking-[0.1em] text-faded">
          {timing.startMonth || "TBC"}
        </span>
        <span className="font-headline text-2xl font-black leading-none tabular-nums">
          {timing.startDay || "—"}
        </span>
        <span className="font-body text-[0.62rem] font-bold uppercase tracking-[0.1em] text-faded">
          {timing.startWeekday.slice(0, 3)}
        </span>
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <TopicStatusStamp status={status} size="sm" />
          {topic.rescheduled_from && status !== "rescheduled" ? (
            <Stamp tone="red" size="sm">
              Rescheduled
            </Stamp>
          ) : null}
          {topic.series ? (
            <Stamp tone="faded" size="sm">
              Series · part {topic.series.index + 1}
            </Stamp>
          ) : null}
          {cohosts.length > 0 ? (
            <Stamp tone="faded" size="sm">
              Co-hosted
            </Stamp>
          ) : null}
        </div>
        <h3 className="mt-1.5 break-words font-headline text-xl font-extrabold leading-tight sm:text-2xl">
          <Link
            href={`/forum/${encodeURIComponent(topic.id)}`}
            className="decoration-stamp decoration-2 underline-offset-4 hover:underline focus-visible:underline"
          >
            {topic.event_name}
          </Link>
        </h3>
        <p className="mt-1 text-sm leading-snug">
          <span className="font-bold">{timing.dateLabel}</span>
          {timing.timeLabel ? (
            <span className="text-faded"> · {timing.timeLabel}</span>
          ) : null}
        </p>
        <p className="mt-0.5 text-sm leading-snug text-ink/90">
          {topic.location?.name ? (
            <span className="break-words">{topic.location.name}</span>
          ) : null}
          {cohosts.length > 0 ? (
            <span className="block text-xs text-faded">
              With{" "}
              {cohosts.map((ref, position) => (
                <span key={ref.id}>
                  {position > 0 ? ", " : ""}
                  <Link
                    href={`/societies/${encodeURIComponent(ref.slug)}`}
                    className={`${LINK_UNDERLINE} font-bold`}
                  >
                    {ref.name}
                  </Link>
                </span>
              ))}
            </span>
          ) : null}
        </p>
      </div>
    </li>
  );
}

function CalendarBoard({ slug }: { slug: string }) {
  const [state, setState] = useState<CalendarState>(INITIAL_STATE);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    getSociety(slug, controller.signal).then(
      (detail) => {
        if (!active) return;
        setState({
          status: "ready",
          detail,
          error: null,
          loadedAt: Date.now(),
          staleError: null,
          refreshing: false,
        });
      },
      (caught: unknown) => {
        if (!active || isAbortError(caught)) return;
        const apiError = toApiError(caught);
        setState((previous) =>
          previous.status === "ready" && previous.detail
            ? { ...previous, refreshing: false, staleError: apiError }
            : {
                ...previous,
                status: "error",
                error: apiError,
                refreshing: false,
              },
        );
      },
    );

    return () => {
      active = false;
      controller.abort();
    };
  }, [slug, version]);

  const handleRefresh = useCallback(() => {
    setState((previous) => ({
      ...previous,
      refreshing: previous.status === "ready",
      staleError: null,
    }));
    setVersion((value) => value + 1);
  }, []);

  const handleRetry = useCallback(() => {
    setState({ ...INITIAL_STATE });
    setVersion((value) => value + 1);
  }, []);

  if (state.status === "loading") {
    return (
      <div className={PAGE_PAD}>
        <Link
          href={`/societies/${encodeURIComponent(slug)}`}
          className={`${LINK_UNDERLINE} inline-flex min-h-11 items-center text-sm font-bold`}
        >
          <span aria-hidden="true" className="mr-1.5">
            ←
          </span>
          Society page
        </Link>
        <CalendarMasthead signedIn />
        <CalendarSkeleton />
      </div>
    );
  }

  if (state.status === "error" || !state.detail) {
    const apiError = state.error;
    if (apiError?.status === 404) {
      return (
        <div className={PAGE_PAD}>
          <div className="mx-auto max-w-2xl">
            <EmptyPanel
              stamp="Not on file"
              tilt="left"
              title="We couldn’t find that society."
            >
              <p>
                The page may have been renamed or removed, or the link may have
                a typo in it.
              </p>
              <Link
                href="/societies"
                className={`${buttonClass("primary")} mt-2 inline-flex`}
              >
                Back to societies
              </Link>
            </EmptyPanel>
          </div>
        </div>
      );
    }
    if (apiError?.status === 403) {
      return (
        <div className={PAGE_PAD}>
          <div className="mx-auto max-w-2xl">
            <PermissionPanel
              stamp="Restricted page"
              title="This society calendar isn’t available to your account."
            >
              <p>{apiError.message}</p>
              <Link
                href="/societies"
                className={`${buttonClass("outline")} mt-2 inline-flex`}
              >
                Back to societies
              </Link>
            </PermissionPanel>
          </div>
        </div>
      );
    }
    return (
      <div className={PAGE_PAD}>
        <div className="mx-auto max-w-2xl space-y-4">
          <ErrorPanel
            title="We couldn’t fetch this society calendar."
            message={
              apiError?.message ??
              "Something went wrong while loading the calendar. Try again in a moment."
            }
            code={apiError?.code}
            onRetry={handleRetry}
          />
          <Link href="/societies" className={buttonClass("outline")}>
            Back to societies
          </Link>
        </div>
      </div>
    );
  }

  const { society } = state.detail;
  const upcoming = [...state.detail.upcoming_events].sort((a, b) => {
    const left = new Date(a.starts_at).getTime();
    const right = new Date(b.starts_at).getTime();
    return (
      (Number.isFinite(left) ? left : 0) - (Number.isFinite(right) ? right : 0)
    );
  });
  const groups = groupByMonth(upcoming);

  return (
    <div className={PAGE_PAD}>
      <Link
        href={`/societies/${encodeURIComponent(society.slug)}`}
        className={`${LINK_UNDERLINE} inline-flex min-h-11 items-center text-sm font-bold`}
      >
        <span aria-hidden="true" className="mr-1.5">
          ←
        </span>
        {society.name}
      </Link>

      <CalendarMasthead signedIn societyName={`${society.name} calendar`} />

      <div className="mt-5 flex flex-wrap items-center gap-2">
        {society.verified ? <VerifiedSeal /> : null}
        <p className="text-sm text-faded" aria-live="polite">
          {pluralize(upcoming.length, "upcoming event")} on file
          {state.loadedAt !== null
            ? `, updated ${formatClock(state.loadedAt)}`
            : ""}
          .
        </p>
      </div>

      <div className="mt-4 flex flex-wrap items-start gap-2">
        <SocietyCalendarDownload slug={society.slug} />
        <button
          type="button"
          onClick={handleRefresh}
          disabled={state.refreshing}
          className={buttonClass("outline", { size: "sm" })}
        >
          {state.refreshing ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      {state.staleError ? (
        <div className="mt-4">
          <StaleNotice
            loadedAt={state.loadedAt}
            onRetry={handleRefresh}
            refreshing={state.refreshing}
            message="Couldn’t refresh this society calendar."
          />
        </div>
      ) : null}

      {upcoming.length === 0 ? (
        <EmptyPanel
          className="mt-6"
          stamp="Nothing ahead"
          title="No upcoming events on this calendar."
        >
          <p>
            When {society.name} files an event with a date still ahead, it will
            appear here and in the calendar feed.
          </p>
        </EmptyPanel>
      ) : (
        <div className="mt-6 space-y-7">
          {groups.map((group) => (
            <section key={group.key} aria-labelledby={`month-${group.key}`}>
              <div className="flex items-center gap-3 border-b-2 border-ink pb-1.5">
                <h2
                  id={`month-${group.key}`}
                  className="font-headline text-2xl font-extrabold leading-tight"
                >
                  {group.key}
                </h2>
                <span className="text-xs tabular-nums text-faded">
                  {pluralize(group.events.length, "event")}
                </span>
              </div>
              <ol className="divide-y divide-ink/30">
                {group.events.map((topic) => (
                  <CalendarEventRow key={topic.id} topic={topic} />
                ))}
              </ol>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

export function SocietyCalendarView({ slug }: { slug: string }) {
  const { user, loading: authLoading } = useAuth();
  const currentPath = useCurrentPath(`/societies/${slug}/calendar`);

  if (authLoading) {
    return (
      <div className={PAGE_PAD}>
        <CalendarMasthead signedIn={false} />
        <LoadingPanel
          className="mt-6"
          label="Checking your press pass…"
          lines={4}
        />
      </div>
    );
  }

  if (!user) {
    return (
      <div className={PAGE_PAD}>
        <CalendarMasthead signedIn={false} />
        <div className="mt-6 max-w-2xl">
          <SignInNotice
            next={currentPath}
            stamp="Press pass required"
            title="Sign in to see this society calendar"
            message="Society calendars and their .ics feeds are for signed-in readers. Sign in and you’ll come straight back here."
          />
        </div>
      </div>
    );
  }

  return <CalendarBoard key={user.id} slug={slug} />;
}

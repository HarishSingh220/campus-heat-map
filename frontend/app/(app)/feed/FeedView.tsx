"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { useAuth } from "@/components/AuthProvider";
import { EventDateBlock } from "@/components/EventDateBlock";
import {
  EmptyPanel,
  ErrorPanel,
  LoadingPanel,
  PermissionPanel,
  SignInNotice,
  SkeletonLines,
  StaleNotice,
} from "@/components/Feedback";
import { SaveButton } from "@/components/SaveButton";
import { Stamp } from "@/components/Stamp";
import { VerifiedSeal } from "@/components/VerifiedSeal";
import {
  getTopics,
  isAbortError,
  toApiError,
  type ApiError,
} from "@/lib/api";
import { PAGE_SIZE } from "@/lib/constants";
import {
  formatClock,
  getEventTiming,
  pluralize,
} from "@/lib/format";
import {
  buttonClass,
  FACT_LABEL,
  LINK_UNDERLINE,
  PAGE_PAD,
} from "@/lib/styles";
import type { Topic } from "@/lib/types";

interface FeedState {
  status: "loading" | "ready" | "error";
  items: Topic[];
  total: number;
  error: ApiError | null;
  loadedAt: number | null;
  staleError: ApiError | null;
  refreshing: boolean;
  loadingMore: boolean;
  loadMoreError: ApiError | null;
}

const INITIAL_STATE: FeedState = {
  status: "loading",
  items: [],
  total: 0,
  error: null,
  loadedAt: null,
  staleError: null,
  refreshing: false,
  loadingMore: false,
  loadMoreError: null,
};

function FeedSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="mt-6 border-2 border-ink p-5"
    >
      <span className="sr-only">Loading the feed…</span>
      <SkeletonLines count={6} />
    </div>
  );
}

function FeedMasthead({ signedIn }: { signedIn: boolean }) {
  return (
    <header className="border-b-2 border-ink pb-6">
      <div className="flex flex-wrap items-center gap-2">
        <Stamp tone="ink" size="sm">
          Live desk
        </Stamp>
        {!signedIn ? (
          <Stamp tone="faded" size="sm">
            Signed out
          </Stamp>
        ) : null}
      </div>
      <h1 className="mt-3 font-headline text-4xl font-black leading-[0.95] tracking-[-0.015em] sm:text-5xl">
        Feed
      </h1>
      <p className="mt-3 max-w-[58ch] text-[1.05rem] leading-relaxed text-ink/90">
        What’s on right now and what’s coming up across campus, straight from
        the noticeboard.
      </p>
    </header>
  );
}

function topicIsOnNow(topic: Topic, now: number): boolean {
  const starts = Date.parse(topic.starts_at);
  const ends = Date.parse(topic.ends_at);
  return (
    Number.isFinite(starts) &&
    Number.isFinite(ends) &&
    starts <= now &&
    now < ends
  );
}

interface FeedCardProps {
  topic: Topic;
  now: number;
  onUnauthorized: () => void;
  onSaveChange: (
    topicId: string,
    next: { saved: boolean; save_count: number },
  ) => void;
}

function FeedCard({
  topic,
  now,
  onUnauthorized,
  onSaveChange,
}: FeedCardProps) {
  const timing = getEventTiming(
    topic.starts_at,
    topic.ends_at,
    topic.all_day,
    topic.timezone,
  );
  const onNow = topicIsOnNow(topic, now);
  const societyRef = topic.society_ref;
  const societyLabel = societyRef?.name ?? topic.society.trim();
  const hostLabel = topic.host.trim();
  const venueName = topic.location?.name?.trim() || "Venue to be confirmed";
  const goingCount = topic.rsvp?.going_count ?? 0;
  const interestedCount = topic.rsvp?.interested_count ?? 0;

  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-3 border-b border-ink/40 py-5 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
      <EventDateBlock
        startsAt={topic.starts_at}
        endsAt={topic.ends_at}
        allDay={topic.all_day}
        timeZone={topic.timezone}
        className="self-start"
      />

      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {societyLabel ? (
            societyRef ? (
              <Link
                href={`/societies/${encodeURIComponent(societyRef.slug)}`}
                className={`font-body text-xs font-bold uppercase tracking-[0.16em] text-stamp ${LINK_UNDERLINE}`}
              >
                {societyLabel}
              </Link>
            ) : (
              <p className="font-body text-xs font-bold uppercase tracking-[0.16em] text-stamp">
                {societyLabel}
              </p>
            )
          ) : null}
          {societyRef?.verified ? <VerifiedSeal /> : null}
          {onNow ? (
            <Stamp tone="red" size="sm">
              On now
            </Stamp>
          ) : null}
        </div>

        <h3 className="mt-1.5 break-words font-headline text-[1.4rem] font-extrabold leading-[1.08] tracking-[-0.01em] text-balance sm:text-[1.6rem]">
          <Link
            href={`/forum/${topic.id}`}
            className="decoration-1 underline-offset-4 hover:text-stamp hover:underline"
          >
            {topic.event_name}
          </Link>
        </h3>

        <p className="mt-2 text-sm leading-relaxed text-ink/90">
          {hostLabel ? (
            <>
              <span className="font-bold">{hostLabel}</span>
              <span className="text-faded"> · </span>
            </>
          ) : null}
          <span>{timing.valid ? timing.rangeLabel : "Date to be confirmed"}</span>
        </p>

        <dl className="mt-2.5 flex flex-wrap items-baseline gap-x-5 gap-y-1.5 text-sm leading-snug">
          <div className="flex items-baseline gap-1.5">
            <dt className={FACT_LABEL}>Venue</dt>
            <dd className="break-words">{venueName}</dd>
          </div>
          <div className="flex items-baseline gap-1.5">
            <dt className={FACT_LABEL}>Going</dt>
            <dd className="tabular-nums">{goingCount}</dd>
          </div>
          <div className="flex items-baseline gap-1.5">
            <dt className={FACT_LABEL}>Interested</dt>
            <dd className="tabular-nums">{interestedCount}</dd>
          </div>
        </dl>

        <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1">
          <Link
            href={`/campus-map?event=${topic.id}`}
            className={`inline-flex min-h-11 items-center text-sm font-bold ${LINK_UNDERLINE}`}
          >
            Venue on campus map
          </Link>
        </div>
      </div>

      <div className="col-start-2 sm:col-start-auto sm:self-start">
        <SaveButton
          topicId={topic.id}
          saved={topic.saved_by_me}
          saveCount={topic.save_count}
          signedIn
          nextPath="/feed"
          size="sm"
          onUnauthorized={onUnauthorized}
          onChange={(next) => onSaveChange(topic.id, next)}
        />
      </div>
    </li>
  );
}

function FeedDesk({ onUnauthorized }: { onUnauthorized: () => void }) {
  const [state, setState] = useState<FeedState>(INITIAL_STATE);
  const [version, setVersion] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    getTopics(
      { view: "upcoming", limit: PAGE_SIZE, offset: 0 },
      controller.signal,
    ).then(
      (response) => {
        if (!active) return;
        setNow(Date.now());
        setState({
          status: "ready",
          items: response.items,
          total: response.total,
          error: null,
          loadedAt: Date.now(),
          staleError: null,
          refreshing: false,
          loadingMore: false,
          loadMoreError: null,
        });
      },
      (caught: unknown) => {
        if (!active || isAbortError(caught)) return;
        const apiError = toApiError(caught);
        if (apiError.status === 401) {
          onUnauthorized();
          return;
        }
        setState((previous) => ({
          ...previous,
          status: previous.status === "ready" ? "ready" : "error",
          error: apiError,
          staleError: previous.status === "ready" ? apiError : null,
          refreshing: false,
        }));
      },
    );

    return () => {
      active = false;
      controller.abort();
    };
  }, [onUnauthorized, version]);

  const handleRefresh = useCallback(() => {
    setState((previous) => ({
      ...previous,
      refreshing: previous.status === "ready",
      staleError: null,
      loadMoreError: null,
    }));
    setVersion((value) => value + 1);
  }, []);

  const handleRetry = useCallback(() => {
    setState({ ...INITIAL_STATE, status: "loading" });
    setVersion((value) => value + 1);
  }, []);

  const handleLoadMore = async () => {
    if (state.loadingMore || state.status !== "ready") return;
    setState((previous) => ({
      ...previous,
      loadingMore: true,
      loadMoreError: null,
    }));
    try {
      const response = await getTopics({
        view: "upcoming",
        limit: PAGE_SIZE,
        offset: state.items.length,
      });
      setNow(Date.now());
      setState((previous) => {
        const existing = new Set(previous.items.map((topic) => topic.id));
        const fresh = response.items.filter(
          (topic) => !existing.has(topic.id),
        );
        return {
          ...previous,
          items: [...previous.items, ...fresh],
          total: response.total,
          loadingMore: false,
        };
      });
    } catch (caught) {
      const apiError = toApiError(caught);
      if (apiError.status === 401) {
        onUnauthorized();
        return;
      }
      setState((previous) => ({
        ...previous,
        loadingMore: false,
        loadMoreError: apiError,
      }));
    }
  };

  const handleSaveChange = useCallback(
    (topicId: string, next: { saved: boolean; save_count: number }) => {
      setState((previous) => ({
        ...previous,
        items: previous.items.map((topic) =>
          topic.id === topicId
            ? {
                ...topic,
                saved_by_me: next.saved,
                save_count: next.save_count,
              }
            : topic,
        ),
      }));
    },
    [],
  );

  const onNowItems = state.items.filter((topic) => topicIsOnNow(topic, now));
  const comingUpItems = state.items.filter((topic) => {
    const starts = Date.parse(topic.starts_at);
    return Number.isFinite(starts) && starts > now;
  });
  const remaining = Math.max(0, state.total - state.items.length);
  const hasVisibleItems = onNowItems.length > 0 || comingUpItems.length > 0;

  return (
    <div className={PAGE_PAD}>
      <FeedMasthead signedIn />

      <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-headline text-2xl font-extrabold leading-tight sm:text-[1.75rem]">
            Today’s edition
          </h2>
          <p className="mt-1 text-sm text-faded" aria-live="polite">
            {state.status === "ready"
              ? `${pluralize(state.total, "upcoming notice")} on file${
                  state.loadedAt !== null
                    ? `, updated ${formatClock(state.loadedAt)}`
                    : ""
                }.`
              : "Ongoing and upcoming notices will appear here."}
          </p>
        </div>
        {state.status === "ready" ? (
          <button
            type="button"
            onClick={handleRefresh}
            disabled={state.refreshing}
            className={buttonClass("outline", { size: "sm" })}
          >
            {state.refreshing ? "Refreshing…" : "Refresh"}
          </button>
        ) : null}
      </div>

      {state.status === "ready" && state.staleError ? (
        <div className="mt-4">
          <StaleNotice
            loadedAt={state.loadedAt}
            onRetry={handleRefresh}
            refreshing={state.refreshing}
            message="Couldn’t refresh the feed."
          />
        </div>
      ) : null}

      {state.status === "loading" ? <FeedSkeleton /> : null}

      {state.status === "error" && state.error?.status === 403 ? (
        <PermissionPanel
          className="mt-5"
          stamp="Access denied"
          title="This account can’t read the feed."
        >
          <p>
            {state.error.message} If you think this is a mistake, check your
            account with the union desk.
          </p>
        </PermissionPanel>
      ) : null}

      {state.status === "error" && state.error?.status !== 403 ? (
        <ErrorPanel
          className="mt-5"
          title="We couldn’t fetch the feed."
          message={
            state.error?.message ??
            "Something went wrong while loading campus events. Try again in a moment."
          }
          code={state.error?.code}
          onRetry={handleRetry}
        />
      ) : null}

      {state.status === "ready" && !hasVisibleItems ? (
        <EmptyPanel
          className="mt-5"
          stamp="Nothing on"
          title="No events on or ahead."
        >
          <p>
            When published notices have a date still ahead, they’ll appear
            here first.
          </p>
          <Link
            href="/forum"
            className={`${buttonClass("outline")} mt-2 inline-flex`}
          >
            Browse the noticeboard
          </Link>
        </EmptyPanel>
      ) : null}

      {state.status === "ready" && hasVisibleItems ? (
        <>
          <section aria-labelledby="feed-on-now" className="mt-6">
            <div className="flex items-baseline justify-between gap-3 border-b-2 border-ink pb-2">
              <h2
                id="feed-on-now"
                className="font-headline text-2xl font-extrabold leading-tight"
              >
                On now
              </h2>
              <p className="text-sm italic text-faded">
                {onNowItems.length > 0
                  ? `${pluralize(onNowItems.length, "event")} underway`
                  : "Nothing underway right now"}
              </p>
            </div>
            {onNowItems.length > 0 ? (
              <ul className="border-t border-ink/40">
                {onNowItems.map((topic) => (
                  <FeedCard
                    key={topic.id}
                    topic={topic}
                    now={now}
                    onUnauthorized={onUnauthorized}
                    onSaveChange={handleSaveChange}
                  />
                ))}
              </ul>
            ) : (
              <p className="border-b border-ink/40 py-4 text-sm italic text-faded">
                Nothing underway right now.
              </p>
            )}
          </section>

          <section aria-labelledby="feed-coming-up" className="mt-8">
            <div className="flex items-baseline justify-between gap-3 border-b-2 border-ink pb-2">
              <h2
                id="feed-coming-up"
                className="font-headline text-2xl font-extrabold leading-tight"
              >
                Coming up
              </h2>
              <p className="text-sm italic text-faded">
                {comingUpItems.length === 0
                  ? "Nothing else on the cards"
                  : `${pluralize(comingUpItems.length, "event")} ahead`}
              </p>
            </div>
            {comingUpItems.length > 0 ? (
              <ul className="border-t border-ink/40">
                {comingUpItems.map((topic) => (
                  <FeedCard
                    key={topic.id}
                    topic={topic}
                    now={now}
                    onUnauthorized={onUnauthorized}
                    onSaveChange={handleSaveChange}
                  />
                ))}
              </ul>
            ) : (
              <p className="border-b border-ink/40 py-4 text-sm italic text-faded">
                Nothing else on the cards yet.
              </p>
            )}
          </section>

          {state.loadMoreError ? (
            <div className="mt-4">
              <ErrorPanel
                title="Couldn’t load more notices."
                message={state.loadMoreError.message}
                code={state.loadMoreError.code}
                onRetry={() => void handleLoadMore()}
                retryLabel="Try again"
              />
            </div>
          ) : null}

          {remaining > 0 ? (
            <div className="mt-6 flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={() => void handleLoadMore()}
                disabled={state.loadingMore}
                className={buttonClass("outline")}
              >
                {state.loadingMore
                  ? "Loading more events…"
                  : `Load more (${remaining} left)`}
              </button>
            </div>
          ) : (
            <p className="mt-6 border-t border-ink/40 pt-4 text-center text-sm italic text-faded">
              End of the feed — all {pluralize(state.total, "notice")} shown.
            </p>
          )}
        </>
      ) : null}
    </div>
  );
}

export function FeedView() {
  const { user, loading: authLoading, clearSession } = useAuth();

  if (authLoading) {
    return (
      <div className={PAGE_PAD}>
        <FeedMasthead signedIn={false} />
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
        <FeedMasthead signedIn={false} />
        <div className="mt-6 max-w-2xl">
          <SignInNotice
            next="/feed"
            stamp="Press pass required"
            title="Sign in to read the feed"
            message="The live feed of ongoing and upcoming campus events is for signed-in readers. Sign in to see what’s on now and what’s coming up."
          />
        </div>
      </div>
    );
  }

  return <FeedDesk key={user.id} onUnauthorized={clearSession} />;
}

"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { useAuth } from "@/components/AuthProvider";
import {
  EmptyPanel,
  ErrorPanel,
  LoadingPanel,
  SignInNotice,
  SkeletonLines,
  StaleNotice,
} from "@/components/Feedback";
import { Stamp } from "@/components/Stamp";
import { TopicCard } from "@/components/TopicCard";
import { getSavedEvents, isAbortError, toApiError, type ApiError } from "@/lib/api";
import { PAGE_SIZE } from "@/lib/constants";
import { formatClock, pluralize } from "@/lib/format";
import { buttonClass, PAGE_PAD } from "@/lib/styles";
import { applyReactions } from "@/lib/topic-utils";
import type { ReactionSummary, Topic } from "@/lib/types";
import { useCurrentPath } from "@/lib/use-current-path";

interface SavedState {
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

const INITIAL_STATE: SavedState = {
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

function SavedSkeleton() {
  return (
    <div role="status" aria-live="polite" className="mt-6 border-2 border-ink p-5">
      <span className="sr-only">Loading your saved events…</span>
      <SkeletonLines count={5} />
    </div>
  );
}

function SavedMasthead({ signedIn }: { signedIn: boolean }) {
  return (
    <header className="border-b-2 border-ink pb-6">
      <div className="flex flex-wrap items-center gap-2">
        <Stamp tone="ink" size="sm">
          Reading list
        </Stamp>
        {!signedIn ? (
          <Stamp tone="faded" size="sm">
            Signed out
          </Stamp>
        ) : null}
      </div>
      <h1 className="mt-3 font-headline text-4xl font-black leading-[0.95] tracking-[-0.015em] sm:text-5xl">
        Saved Events
      </h1>
      <p className="mt-3 max-w-[58ch] text-[1.05rem] leading-relaxed text-ink/90">
        Every notice you’ve bookmarked, newest save first. Tap the star on a
        notice to remove it from this list.
      </p>
    </header>
  );
}

function SavedDesk({ userId }: { userId: string }) {
  const [state, setState] = useState<SavedState>(INITIAL_STATE);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    getSavedEvents({ limit: PAGE_SIZE, offset: 0 }, controller.signal).then(
      (response) => {
        if (!active) return;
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
  }, [version]);

  const handleRefresh = useCallback(() => {
    setState((previous) => ({
      ...previous,
      refreshing: previous.status === "ready",
      staleError: null,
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
      const response = await getSavedEvents({
        limit: PAGE_SIZE,
        offset: state.items.length,
      });
      setState((previous) => {
        const existing = new Set(previous.items.map((topic) => topic.id));
        const fresh = response.items.filter((topic) => !existing.has(topic.id));
        return {
          ...previous,
          items: [...previous.items, ...fresh],
          total: response.total,
          loadingMore: false,
        };
      });
    } catch (caught) {
      setState((previous) => ({
        ...previous,
        loadingMore: false,
        loadMoreError: toApiError(caught),
      }));
    }
  };

  const handleReactionsChange = useCallback(
    (topicId: string, reactions: ReactionSummary[]) => {
      setState((previous) => ({
        ...previous,
        items: previous.items.map((topic) =>
          topic.id === topicId ? applyReactions(topic, reactions) : topic,
        ),
      }));
    },
    [],
  );

  const handleDeleted = useCallback((topicId: string) => {
    setState((previous) => ({
      ...previous,
      items: previous.items.filter((topic) => topic.id !== topicId),
      total: Math.max(0, previous.total - 1),
    }));
  }, []);

  const handleSaveChange = useCallback(
    (topicId: string, next: { saved: boolean; save_count: number }) => {
      if (next.saved) return;
      setState((previous) => ({
        ...previous,
        items: previous.items.filter((topic) => topic.id !== topicId),
        total: Math.max(0, previous.total - 1),
      }));
    },
    [],
  );

  const remaining = Math.max(0, state.total - state.items.length);

  return (
    <div className={PAGE_PAD}>
      <SavedMasthead signedIn />

      <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-headline text-2xl font-extrabold leading-tight sm:text-[1.75rem]">
            Your bookmarks
          </h2>
          <p className="mt-1 text-sm text-faded" aria-live="polite">
            {state.status === "ready"
              ? `${pluralize(state.total, "saved event")} on file${
                  state.loadedAt !== null
                    ? `, updated ${formatClock(state.loadedAt)}`
                    : ""
                }.`
              : "Bookmarked notices will appear here."}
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
            message="Couldn’t refresh your saved events."
          />
        </div>
      ) : null}

      {state.status === "loading" ? <SavedSkeleton /> : null}

      {state.status === "error" ? (
        <ErrorPanel
          className="mt-5"
          title="We couldn’t fetch your saved events."
          message={
            state.error?.message ??
            "Something went wrong while loading your bookmarks. Try again in a moment."
          }
          code={state.error?.code}
          onRetry={handleRetry}
        />
      ) : null}

      {state.status === "ready" && state.items.length === 0 ? (
        <EmptyPanel
          className="mt-5"
          stamp="Nothing saved"
          title="No bookmarked events yet."
        >
          <p>
            Open any notice on the forum and press{" "}
            <span aria-hidden="true">☆</span> Save to keep it here.
          </p>
          <Link
            href="/forum"
            className={`${buttonClass("outline")} mt-2 inline-flex`}
          >
            Browse the forum
          </Link>
        </EmptyPanel>
      ) : null}

      {state.status === "ready" && state.items.length > 0 ? (
        <>
          <div className="mt-5 border-t-2 border-ink">
            {state.items.map((topic, index) => (
              <TopicCard
                key={topic.id}
                topic={topic}
                lead={index === 0}
                currentUserId={userId}
                authLoading={false}
                onReactionsChange={handleReactionsChange}
                onDeleted={handleDeleted}
                onSaveChange={handleSaveChange}
              />
            ))}
          </div>

          {remaining > 0 ? (
            <div className="mt-2 flex flex-col items-center gap-2 border-t border-ink/40 pt-4">
              {state.loadMoreError ? (
                <p
                  role="alert"
                  className="border-l-4 border-stamp pl-3 text-sm font-bold text-stamp"
                >
                  Couldn’t load more: {state.loadMoreError.message}
                </p>
              ) : null}
              <button
                type="button"
                onClick={handleLoadMore}
                disabled={state.loadingMore}
                className={buttonClass("outline")}
              >
                {state.loadingMore
                  ? "Loading more saved events…"
                  : `Load more (${remaining} left)`}
              </button>
            </div>
          ) : (
            <p className="mt-2 border-t border-ink/40 pt-4 text-center text-sm italic text-faded">
              End of saved events — all {pluralize(state.total, "notice")} shown.
            </p>
          )}
        </>
      ) : null}
    </div>
  );
}

export function SavedView() {
  const { user, loading: authLoading } = useAuth();
  const currentPath = useCurrentPath("/saved");

  if (authLoading) {
    return (
      <div className={PAGE_PAD}>
        <SavedMasthead signedIn={false} />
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
        <SavedMasthead signedIn={false} />
        <div className="mt-6 max-w-2xl">
          <SignInNotice
            next={currentPath}
            stamp="Press pass required"
            title="Sign in to see your saved events"
            message="Bookmarks are tied to your account. Sign in to keep a reading list of campus events across devices."
          />
        </div>
      </div>
    );
  }

  return <SavedDesk key={user.id} userId={user.id} />;
}

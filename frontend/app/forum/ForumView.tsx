"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";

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
import { VerifiedSeal } from "@/components/VerifiedSeal";
import {
  getMe,
  getTopics,
  isAbortError,
  toApiError,
  type ApiError,
} from "@/lib/api";
import { PAGE_SIZE } from "@/lib/constants";
import { formatClock, pluralize, signInPath } from "@/lib/format";
import {
  buttonClass,
  FACT_LABEL,
  LINK_UNDERLINE,
  PAGE_PAD,
} from "@/lib/styles";
import { applyReactions } from "@/lib/topic-utils";
import { useCurrentPath } from "@/lib/use-current-path";
import type { ReactionSummary, Topic, TopicView, User } from "@/lib/types";

interface ForumState {
  view: TopicView;
  items: Topic[];
  total: number;
  status: "loading" | "ready" | "error";
  error: ApiError | null;
  loadedAt: number | null;
  staleError: ApiError | null;
  refreshing: boolean;
  loadingMore: boolean;
  loadMoreError: ApiError | null;
}

const INITIAL_STATE: ForumState = {
  view: "upcoming",
  items: [],
  total: 0,
  status: "loading",
  error: null,
  loadedAt: null,
  staleError: null,
  refreshing: false,
  loadingMore: false,
  loadMoreError: null,
};

function ForumSkeleton() {
  return (
    <div role="status" aria-live="polite" className="mt-5 space-y-5">
      <span className="sr-only">Loading the latest notices…</span>
      {[0, 1, 2].map((index) => (
        <div key={index} className="border-2 border-ink p-5 sm:p-6">
          <div className="h-3 w-24 bg-ink/15 motion-safe:animate-pulse" />
          <div className="mt-3 h-8 w-11/12 bg-ink/15 motion-safe:animate-pulse sm:w-3/4" />
          <SkeletonLines count={index === 0 ? 4 : 3} className="mt-4" />
        </div>
      ))}
    </div>
  );
}

/**
 * The forum is for signed-in readers only, so the page header is rendered for
 * both branches with copy that matches the reader's state.
 */
function ForumMasthead({
  signedIn,
  children,
}: {
  signedIn: boolean;
  children?: ReactNode;
}) {
  return (
    <header className="border-b-2 border-ink pb-6">
      <div
        className={
          children
            ? "grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,21rem)] lg:items-end lg:gap-10"
            : undefined
        }
      >
        <div className="min-w-0">
          <p className="font-body text-xs font-bold uppercase tracking-[0.2em] text-stamp">
            Campus noticeboard
          </p>
          <h1 className="mt-2 font-headline text-4xl font-black leading-[0.95] tracking-[-0.015em] sm:text-5xl">
            The Forum
          </h1>
          <p className="mt-4 max-w-[58ch] text-[1.05rem] leading-relaxed text-ink/90">
            {signedIn
              ? "Events, talks, markets and mixers, filed by students and societies. Read the notices, add your voice, or post one of your own."
              : "Events, talks, markets and mixers, filed by students and societies. Sign in with your campus account to read the notices, react to events and join the conversation."}
          </p>
        </div>
        {children ? <div className="min-w-0">{children}</div> : null}
      </div>
    </header>
  );
}

/** Shown instead of the noticeboard when nobody is signed in. No API calls. */
function SignedOutForum({ nextPath }: { nextPath: string }) {
  return (
    <div className={PAGE_PAD}>
      <ForumMasthead signedIn={false} />
      <div className="mt-6 max-w-2xl">
        <SignInNotice
          next={nextPath}
          stamp="Press pass required"
          title="Sign in to read the noticeboard"
          message="The Campus Chronicle’s forum is for signed-in readers. Sign in with your campus account to read the latest notices, react to events and join the conversation."
        >
          <ul className="list-disc space-y-1.5 pl-5 marker:text-stamp">
            <li>Read event notices filed by students and societies.</li>
            <li>React to notices and add your voice in the comments.</li>
            <li>Verified contributors can file new notices of their own.</li>
          </ul>
        </SignInNotice>
      </div>
    </div>
  );
}

/** Signed-in CTA: /api/me decides whether this reader may post. */
function PostEventGate({ userId }: { userId: string }) {
  const { clearSession } = useAuth();
  const [state, setState] = useState<{
    status: "loading" | "ready" | "error";
    profile: User | null;
    error: ApiError | null;
  }>({ status: "loading", profile: null, error: null });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    getMe(controller.signal).then(
      (profile) => {
        if (active) setState({ status: "ready", profile, error: null });
      },
      (caught: unknown) => {
        if (!active || isAbortError(caught)) return;
        const apiError = toApiError(caught);
        if (apiError.status === 401) {
          // The session has ended: the forum wrapper shows the sign-in prompt.
          clearSession();
          return;
        }
        setState({ status: "error", profile: null, error: apiError });
      },
    );
    return () => {
      active = false;
      controller.abort();
    };
  }, [userId, version, clearSession]);

  const retry = () => {
    setState({ status: "loading", profile: null, error: null });
    setVersion((value) => value + 1);
  };

  if (state.status === "loading") {
    return (
      <div
        role="status"
        aria-live="polite"
        className="border-2 border-ink p-4"
      >
        <div className="flex items-center gap-3">
          <Stamp tone="ink" size="sm">
            Checking status
          </Stamp>
        </div>
        <SkeletonLines count={2} className="mt-3" />
        <span className="sr-only">Checking your verification status…</span>
      </div>
    );
  }

  if (state.status === "error") {
    const apiError = state.error;
    const needsSignIn = apiError?.status === 403;
    return (
      <div className="border-2 border-ink p-4">
        <Stamp tone="ink" size="sm">
          Status unknown
        </Stamp>
        <p role="alert" className="mt-3 text-sm leading-relaxed">
          {apiError?.status === 404
            ? "We couldn’t find your contributor record, so posting is on hold for now."
            : (apiError?.message ??
              "We couldn’t check your verification status.")}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={retry}
            className={buttonClass("outline", { size: "sm" })}
          >
            Try again
          </button>
          {needsSignIn ? (
            <Link
              href={signInPath("/forum")}
              className={buttonClass("primary", { size: "sm" })}
            >
              Sign in again
            </Link>
          ) : (
            <Link href="/profile" className={buttonClass("outline", { size: "sm" })}>
              Open your desk
            </Link>
          )}
        </div>
      </div>
    );
  }

  const profile = state.profile;

  if (profile && !profile.is_verified) {
    return (
      <div className="border-2 border-stamp p-4">
        <Stamp tone="red" tilt="right">
          Not yet verified
        </Stamp>
        <h2 className="mt-3 font-headline text-xl font-extrabold leading-tight">
          Only verified accounts can post events.
        </h2>
        <p className="mt-2 text-sm leading-relaxed">
          You’re signed in as{" "}
          <strong className="font-bold">{profile.display_name}</strong>, but
          your account hasn’t been verified yet. Once a society officer or the
          union desk marks it verified, the post button will appear here.
        </p>
        <Link
          href="/profile"
          className={`${LINK_UNDERLINE} mt-2 inline-flex min-h-11 items-center text-sm font-bold`}
        >
          View your account status
        </Link>
      </div>
    );
  }

  return (
    <div className="border-2 border-ink p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className={FACT_LABEL}>Verified contributor</p>
        <VerifiedSeal />
      </div>
      <h2 className="mt-2 font-headline text-xl font-extrabold leading-tight">
        Got something to announce?
      </h2>
      <Link href="/forum/new" className={`${buttonClass("primary")} mt-3 w-full`}>
        Post an event
      </Link>
    </div>
  );
}

/**
 * The noticeboard itself. Only mounted once AuthProvider has a signed-in
 * user, so it always fetches with a real session attached.
 */
function ForumDesk({ userId }: { userId: string }) {
  const { clearSession } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const view: TopicView =
    searchParams.get("view") === "past" ? "past" : "upcoming";
  const [storedForum, setForum] = useState<ForumState>(INITIAL_STATE);
  const [version, setVersion] = useState(0);
  // State is tagged with the view it was loaded for, so a URL change (tab
  // click or browser back/forward) reads as loading until the new view lands.
  const forum: ForumState =
    storedForum.view === view
      ? storedForum
      : { ...INITIAL_STATE, view };

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    getTopics(
      { limit: PAGE_SIZE, offset: 0, view },
      controller.signal,
    ).then(
      (response) => {
        if (!active) return;
        setForum((previous) => ({
          ...previous,
          view,
          items: response.items,
          total: response.total,
          status: "ready",
          error: null,
          loadedAt: Date.now(),
          staleError: null,
          refreshing: false,
          loadMoreError: null,
        }));
      },
      (caught: unknown) => {
        if (!active || isAbortError(caught)) return;
        const apiError = toApiError(caught);
        if (apiError.status === 401) {
          // Session expired while viewing: switch to the sign-in prompt
          // instead of an error panel.
          clearSession();
          return;
        }
        setForum((previous) =>
          previous.status === "ready" && previous.view === view
            ? { ...previous, refreshing: false, staleError: apiError }
            : {
                ...previous,
                view,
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
  }, [userId, version, view, clearSession]);

  const handleViewChange = (nextView: TopicView) => {
    if (nextView === view) return;
    const params = new URLSearchParams(searchParams.toString());
    if (nextView === "upcoming") {
      params.delete("view");
    } else {
      params.set("view", nextView);
    }
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, {
      scroll: false,
    });
  };

  const handleRetry = () => {
    setForum((previous) => ({
      ...previous,
      view,
      status: "loading",
      error: null,
    }));
    setVersion((value) => value + 1);
  };

  const handleRefresh = () => {
    setForum((previous) => ({
      ...previous,
      view,
      refreshing: true,
      staleError: null,
      loadMoreError: null,
    }));
    setVersion((value) => value + 1);
  };

  const handleLoadMore = async () => {
    if (forum.loadingMore || forum.status !== "ready") return;
    const offset = forum.items.length;
    setForum((previous) => ({
      ...previous,
      loadingMore: true,
      loadMoreError: null,
    }));
    try {
      const response = await getTopics({ limit: PAGE_SIZE, offset, view });
      setForum((previous) => {
        const existing = new Set(previous.items.map((topic) => topic.id));
        const fresh = response.items.filter(
          (topic) => !existing.has(topic.id),
        );
        return {
          ...previous,
          view,
          items: [...previous.items, ...fresh],
          total: response.total,
          loadingMore: false,
          loadMoreError: null,
          loadedAt: Date.now(),
        };
      });
    } catch (caught) {
      if (isAbortError(caught)) {
        setForum((previous) => ({ ...previous, loadingMore: false }));
        return;
      }
      const apiError = toApiError(caught);
      if (apiError.status === 401) {
        clearSession();
        return;
      }
      setForum((previous) => ({
        ...previous,
        loadingMore: false,
        loadMoreError: apiError,
      }));
    }
  };

  const handleReactionsChange = useCallback(
    (topicId: string, reactions: ReactionSummary[]) => {
      setForum((previous) => ({
        ...previous,
        items: previous.items.map((topic) =>
          topic.id === topicId ? applyReactions(topic, reactions) : topic,
        ),
      }));
    },
    [],
  );

  const handleDeleted = useCallback((topicId: string) => {
    setForum((previous) => ({
      ...previous,
      items: previous.items.filter((topic) => topic.id !== topicId),
      total: Math.max(0, previous.total - 1),
    }));
  }, []);

  const remaining = Math.max(0, forum.total - forum.items.length);
  const isUpcoming = view === "upcoming";
  const viewCopy = isUpcoming
    ? {
        title: "Upcoming notices",
        caption: "Fresh from the noticeboard.",
        readySummary: (total: number, loadedAt: number | null) =>
          `${pluralize(total, "upcoming notice")} on file${
            loadedAt !== null ? `, updated ${formatClock(loadedAt)}` : ""
          }.`,
        emptyStamp: "Nothing ahead",
        emptyTitle: "No upcoming events on the board.",
        emptyBody:
          "When verified contributors or societies file events with dates still ahead, they’ll appear here first.",
        endLabel: (total: number) =>
          `End of upcoming notices — all ${pluralize(total, "notice")} shown.`,
      }
    : {
        title: "Past notices",
        caption: "From the archive.",
        readySummary: (total: number, loadedAt: number | null) =>
          `${pluralize(total, "past notice")} in the archive${
            loadedAt !== null ? `, updated ${formatClock(loadedAt)}` : ""
          }.`,
        emptyStamp: "Archive empty",
        emptyTitle: "No past notices on file yet.",
        emptyBody:
          "Events move to the archive once they finish, are cancelled or are marked completed.",
        endLabel: (total: number) =>
          `End of the archive — all ${pluralize(total, "notice")} shown.`,
      };

  return (
    <div className={PAGE_PAD}>
      <ForumMasthead signedIn>
        <PostEventGate key={userId} userId={userId} />
      </ForumMasthead>

      <nav
        aria-label="Noticeboard view"
        className="mt-6 flex flex-wrap gap-2 border-b-2 border-ink"
      >
        {(
          [
            { key: "upcoming", label: "Upcoming" },
            { key: "past", label: "Past" },
          ] as const
        ).map((tab) => {
          const active = view === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => handleViewChange(tab.key)}
              aria-current={active ? "page" : undefined}
              className={`-mb-0.5 inline-flex min-h-11 items-center border-2 px-4 pb-2.5 pt-2 font-body text-base font-bold transition-colors ${
                active
                  ? "border-ink border-b-newsprint bg-ink text-newsprint"
                  : "border-ink/40 border-b-transparent bg-transparent text-ink hover:border-ink hover:bg-newsprint-dim"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </nav>

      <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-headline text-2xl font-extrabold leading-tight sm:text-[1.75rem]">
            {viewCopy.title}
          </h2>
          <p className="mt-1 text-sm text-faded" aria-live="polite">
            {forum.status === "ready"
              ? viewCopy.readySummary(forum.total, forum.loadedAt)
              : viewCopy.caption}
          </p>
        </div>
        {forum.status === "ready" ? (
          <button
            type="button"
            onClick={handleRefresh}
            disabled={forum.refreshing}
            className={buttonClass("outline", { size: "sm" })}
          >
            {forum.refreshing ? "Refreshing…" : "Refresh"}
          </button>
        ) : null}
      </div>

      {forum.status === "ready" && forum.staleError ? (
        <div className="mt-4">
          <StaleNotice
            loadedAt={forum.loadedAt}
            onRetry={handleRefresh}
            refreshing={forum.refreshing}
            message="Couldn’t refresh the noticeboard."
          />
        </div>
      ) : null}

      {forum.status === "loading" ? <ForumSkeleton /> : null}

      {forum.status === "error" ? (
        <ErrorPanel
          className="mt-5"
          title="The presses jammed."
          message={
            forum.error?.message ??
            "We couldn’t load the noticeboard. Try again in a moment."
          }
          code={forum.error?.code}
          onRetry={handleRetry}
        />
      ) : null}

      {forum.status === "ready" && forum.items.length === 0 ? (
        <EmptyPanel
          className="mt-5"
          stamp={viewCopy.emptyStamp}
          title={viewCopy.emptyTitle}
        >
          <p>{viewCopy.emptyBody}</p>
          {isUpcoming ? (
            <Link
              href="/forum/new"
              className={`${buttonClass("primary")} mt-2 inline-flex`}
            >
              Post an event
            </Link>
          ) : (
            <Link
              href="/societies"
              className={`${buttonClass("outline")} mt-2 inline-flex`}
            >
              Browse societies
            </Link>
          )}
        </EmptyPanel>
      ) : null}

      {forum.status === "ready" && forum.items.length > 0 ? (
        <>
          <div className="mt-5 border-t-2 border-ink">
            {forum.items.map((topic, index) => (
              <TopicCard
                key={topic.id}
                topic={topic}
                lead={index === 0}
                currentUserId={userId}
                authLoading={false}
                onReactionsChange={handleReactionsChange}
                onDeleted={handleDeleted}
              />
            ))}
          </div>

          {remaining > 0 ? (
            <div className="mt-2 flex flex-col items-center gap-3 pt-4">
              {forum.loadMoreError ? (
                <div
                  role="alert"
                  className="flex w-full max-w-xl flex-wrap items-center gap-x-3 gap-y-1 border-l-4 border-stamp bg-newsprint-dim px-3 py-2 text-sm font-bold text-stamp"
                >
                  <span>{forum.loadMoreError.message}</span>
                  <button
                    type="button"
                    onClick={handleLoadMore}
                    className={`${LINK_UNDERLINE} min-h-11 text-ink`}
                  >
                    Try again
                  </button>
                </div>
              ) : null}
              <button
                type="button"
                onClick={handleLoadMore}
                disabled={forum.loadingMore}
                className={buttonClass("outline")}
              >
                {forum.loadingMore
                  ? "Loading more notices…"
                  : `Load more notices (${remaining} left)`}
              </button>
            </div>
          ) : (
            <p className="mt-2 border-t border-ink/40 pt-4 text-center text-sm italic text-faded">
              {viewCopy.endLabel(forum.total)}
            </p>
          )}
        </>
      ) : null}
    </div>
  );
}

export function ForumView() {
  const { user, loading: authLoading } = useAuth();
  const currentPath = useCurrentPath("/forum");

  if (authLoading) {
    return (
      <div className={PAGE_PAD}>
        <ForumMasthead signedIn={false} />
        <LoadingPanel
          className="mt-6"
          label="Checking your press pass…"
          lines={4}
        />
      </div>
    );
  }

  // The forum API needs a session; signed-out visitors get a prompt and no
  // requests are made.
  if (!user) {
    return <SignedOutForum nextPath={currentPath} />;
  }

  return <ForumDesk key={user.id} userId={user.id} />;
}

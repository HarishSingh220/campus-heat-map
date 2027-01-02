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
import { VerifiedSeal } from "@/components/VerifiedSeal";
import {
  followSociety,
  getSocieties,
  isAbortError,
  toApiError,
  type ApiError,
} from "@/lib/api";
import { PAGE_SIZE } from "@/lib/constants";
import { formatClock, pluralize } from "@/lib/format";
import { buttonClass, LINK_UNDERLINE, PAGE_PAD } from "@/lib/styles";
import type { Society } from "@/lib/types";
import { useCurrentPath } from "@/lib/use-current-path";

function roleLabel(role: Society["membership_role"]): string | null {
  if (role === "owner") return "Owner";
  if (role === "editor") return "Editor";
  if (role === "viewer") return "Member";
  return null;
}

interface DirectoryState {
  status: "loading" | "ready" | "error";
  items: Society[];
  total: number;
  error: ApiError | null;
  loadedAt: number | null;
  staleError: ApiError | null;
  refreshing: boolean;
  loadingMore: boolean;
  loadMoreError: string | null;
}

const INITIAL_STATE: DirectoryState = {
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

function DirectorySkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="mt-6 grid gap-4 sm:grid-cols-2"
    >
      <span className="sr-only">Loading the society directory…</span>
      {[0, 1, 2, 3].map((index) => (
        <div key={index} className="border-2 border-ink p-5">
          <div className="h-3 w-20 bg-ink/15 motion-safe:animate-pulse" />
          <div className="mt-3 h-7 w-3/4 bg-ink/15 motion-safe:animate-pulse" />
          <SkeletonLines count={3} className="mt-3" />
        </div>
      ))}
    </div>
  );
}

function SocietyMasthead({ signedIn }: { signedIn: boolean }) {
  return (
    <header className="border-b-2 border-ink pb-6">
      <div className="flex flex-wrap items-center gap-3">
        <p className="font-body text-xs font-bold uppercase tracking-[0.2em] text-stamp">
          Campus directory
        </p>
        <Stamp tone="ink" size="sm">
          {signedIn ? "Signed in" : "Open to all"}
        </Stamp>
      </div>
      <h1 className="mt-3 font-headline text-4xl font-black leading-[0.95] tracking-[-0.015em] text-balance sm:text-5xl lg:text-[3.4rem]">
        Societies
      </h1>
      <p className="mt-3 max-w-[60ch] text-[1.05rem] leading-relaxed text-ink/90">
        Every verified club, society and student body on the Chronicle. Follow
        the ones you care about to keep their notices close at hand.
      </p>
    </header>
  );
}

function SocietyCard({
  society,
  onFollowChange,
  onUnauthorized,
}: {
  society: Society;
  onFollowChange: (societyId: string, patch: Partial<Society>) => void;
  onUnauthorized: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [followError, setFollowError] = useState<string | null>(null);
  const role = roleLabel(society.membership_role);
  const claimPending = society.my_claim_status === "pending";

  const handleFollow = async () => {
    if (busy) return;
    setBusy(true);
    setFollowError(null);
    try {
      const result = await followSociety(society.slug, !society.following);
      onFollowChange(society.id, {
        following: result.following,
        follower_count: result.follower_count,
      });
    } catch (caught) {
      const apiError = toApiError(caught);
      if (apiError.status === 401) {
        onUnauthorized();
        return;
      }
      setFollowError(apiError.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="min-w-0">
      <article className="flex h-full flex-col border-2 border-ink bg-newsprint p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
          <p className="font-body text-[0.7rem] font-bold uppercase tracking-[0.14em] text-stamp">
            Society desk
          </p>
          {society.verified ? <VerifiedSeal /> : null}
          {role ? (
            <Stamp tone="ink" size="sm">
              {role}
            </Stamp>
          ) : null}
          {claimPending ? (
            <Stamp tone="faded" size="sm">
              Claim pending
            </Stamp>
          ) : null}
        </div>

        <h2 className="mt-2 break-words font-headline text-[1.5rem] font-extrabold leading-[1.05]">
          <Link
            href={`/societies/${encodeURIComponent(society.slug)}`}
            className="decoration-stamp decoration-2 underline-offset-[5px] hover:underline focus-visible:underline"
          >
            {society.name}
          </Link>
        </h2>

        {society.description ? (
          <p className="mt-2 line-clamp-3 break-words text-[0.97rem] leading-relaxed text-ink/90">
            {society.description}
          </p>
        ) : (
          <p className="mt-2 text-sm italic text-faded">
            No description on file yet.
          </p>
        )}

        <div className="mt-auto border-t border-ink/30 pt-3">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <p className="text-sm text-faded" aria-live="polite">
              <span className="font-bold tabular-nums text-ink">
                {society.follower_count}
              </span>{" "}
              {society.follower_count === 1 ? "follower" : "followers"}
              {society.following ? " · you follow" : ""}
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <button
                type="button"
                onClick={handleFollow}
                disabled={busy}
                aria-pressed={society.following}
                className={buttonClass(
                  society.following ? "outline" : "primary",
                  { size: "sm" },
                )}
              >
                {busy
                  ? "Saving…"
                  : society.following
                    ? "Unfollow"
                    : "Follow"}
              </button>
              <Link
                href={`/societies/${encodeURIComponent(society.slug)}`}
                className={`${LINK_UNDERLINE} inline-flex min-h-11 items-center text-sm font-bold`}
              >
                Open page
              </Link>
            </div>
          </div>
          {followError ? (
            <p
              role="alert"
              className="mt-2 border-l-4 border-stamp pl-2 text-sm font-bold leading-snug text-stamp"
            >
              Couldn’t update follow: {followError}
            </p>
          ) : null}
        </div>
      </article>
    </li>
  );
}

function SocietiesDesk({ userId }: { userId: string }) {
  const { clearSession } = useAuth();
  const [directory, setDirectory] = useState<DirectoryState>(INITIAL_STATE);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    getSocieties({ limit: PAGE_SIZE, offset: 0 }, controller.signal).then(
      (response) => {
        if (!active) return;
        setDirectory((previous) => ({
          ...previous,
          status: "ready",
          items: response.items,
          total: response.total,
          error: null,
          staleError: null,
          loadedAt: Date.now(),
          refreshing: false,
          loadingMore: false,
          loadMoreError: null,
        }));
      },
      (caught: unknown) => {
        if (!active || isAbortError(caught)) return;
        const apiError = toApiError(caught);
        if (apiError.status === 401) {
          clearSession();
          return;
        }
        setDirectory((previous) => {
          if (previous.status === "ready") {
            return {
              ...previous,
              refreshing: false,
              staleError: apiError,
            };
          }
          return {
            ...previous,
            status: "error",
            error: apiError,
            refreshing: false,
          };
        });
      },
    );

    return () => {
      active = false;
      controller.abort();
    };
  }, [userId, version, clearSession]);

  const handleRefresh = useCallback(() => {
    setDirectory((previous) => ({
      ...previous,
      refreshing: true,
      staleError: null,
    }));
    setVersion((value) => value + 1);
  }, []);

  const handleRetry = useCallback(() => {
    setDirectory({ ...INITIAL_STATE });
    setVersion((value) => value + 1);
  }, []);

  const handleLoadMore = useCallback(async () => {
    let shouldFetch = false;
    setDirectory((previous) => {
      if (previous.loadingMore || previous.status !== "ready") return previous;
      shouldFetch = true;
      return { ...previous, loadingMore: true, loadMoreError: null };
    });
    if (!shouldFetch) return;

    const offset = directory.items.length;
    try {
      const response = await getSocieties({ limit: PAGE_SIZE, offset });
      setDirectory((previous) => {
        const seen = new Set(previous.items.map((item) => item.id));
        const fresh = response.items.filter((item) => !seen.has(item.id));
        return {
          ...previous,
          items: [...previous.items, ...fresh],
          total: response.total,
          loadingMore: false,
          loadMoreError: null,
        };
      });
    } catch (caught) {
      const apiError = toApiError(caught);
      if (apiError.status === 401) {
        clearSession();
        return;
      }
      setDirectory((previous) => ({
        ...previous,
        loadingMore: false,
        loadMoreError: apiError.message,
      }));
    }
  }, [directory.items.length, clearSession]);

  const handleFollowChange = useCallback(
    (societyId: string, patch: Partial<Society>) => {
      setDirectory((previous) => ({
        ...previous,
        items: previous.items.map((item) =>
          item.id === societyId ? { ...item, ...patch } : item,
        ),
      }));
    },
    [],
  );

  const remaining = Math.max(0, directory.total - directory.items.length);

  return (
    <div className={PAGE_PAD}>
      <SocietyMasthead signedIn />

      {directory.status === "loading" ? <DirectorySkeleton /> : null}

      {directory.status === "error" && directory.error ? (
        <div className="mt-6">
          {directory.error.status === 403 ? (
            <PermissionPanel
              stamp="Directory closed"
              title="The society directory isn’t open to this account yet."
            >
              <p>{directory.error.message}</p>
            </PermissionPanel>
          ) : (
            <ErrorPanel
              title="We couldn’t fetch the society directory."
              message={
                directory.error.message ||
                "Something went wrong while loading societies. Try again in a moment."
              }
              code={directory.error.code}
              onRetry={handleRetry}
            />
          )}
        </div>
      ) : null}

      {directory.status === "ready" ? (
        <>
          <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0">
              <h2 className="font-headline text-2xl font-extrabold leading-tight sm:text-[1.75rem]">
                All societies
              </h2>
              <p className="mt-1 text-sm text-faded" aria-live="polite">
                {pluralize(directory.total, "society", "societies")} on file
                {directory.loadedAt !== null
                  ? `, updated ${formatClock(directory.loadedAt)}`
                  : ""}
                .
              </p>
            </div>
            <button
              type="button"
              onClick={handleRefresh}
              disabled={directory.refreshing}
              className={buttonClass("outline", { size: "sm" })}
            >
              {directory.refreshing ? "Refreshing…" : "Refresh"}
            </button>
          </div>

          {directory.staleError ? (
            <div className="mt-4">
              <StaleNotice
                loadedAt={directory.loadedAt}
                onRetry={handleRefresh}
                refreshing={directory.refreshing}
                message="Couldn’t refresh the directory."
              />
            </div>
          ) : null}

          {directory.items.length === 0 ? (
            <EmptyPanel
              className="mt-5"
              stamp="Directory empty"
              title="No societies are listed yet."
            >
              <p>
                When the union desk adds societies to the directory, they’ll
                appear here with their pages, events and followers.
              </p>
              <Link
                href="/forum"
                className={`${buttonClass("outline")} mt-2 inline-flex`}
              >
                Back to the forum
              </Link>
            </EmptyPanel>
          ) : (
            <ul className="mt-5 grid gap-4 sm:grid-cols-2">
              {directory.items.map((society) => (
                <SocietyCard
                  key={society.id}
                  society={society}
                  onFollowChange={handleFollowChange}
                  onUnauthorized={clearSession}
                />
              ))}
            </ul>
          )}

          {directory.loadMoreError ? (
            <div
              role="alert"
              className="mt-4 border-l-4 border-stamp pl-3 text-sm font-bold leading-snug text-stamp"
            >
              Couldn’t load more societies: {directory.loadMoreError}
            </div>
          ) : null}

          {directory.items.length > 0 ? (
            remaining > 0 ? (
              <div className="mt-6 flex justify-center border-t border-ink/40 pt-5">
                <button
                  type="button"
                  onClick={handleLoadMore}
                  disabled={directory.loadingMore}
                  className={buttonClass("outline")}
                >
                  {directory.loadingMore
                    ? "Loading more…"
                    : `Load more societies (${remaining} left)`}
                </button>
              </div>
            ) : (
              <p className="mt-6 border-t border-ink/40 pt-5 text-center text-sm italic text-faded">
                End of the directory — all{" "}
                {pluralize(directory.total, "society", "societies")} shown.
              </p>
            )
          ) : null}
        </>
      ) : null}
    </div>
  );
}

export function SocietiesView() {
  const { user, loading: authLoading } = useAuth();
  const currentPath = useCurrentPath("/societies");

  if (authLoading) {
    return (
      <div className={PAGE_PAD}>
        <SocietyMasthead signedIn={false} />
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
        <SocietyMasthead signedIn={false} />
        <SignInNotice
          className="mt-6"
          next={currentPath}
          title="Sign in to open the society directory"
          message="Society pages, follower lists and claim requests are available to signed-in readers of the Chronicle."
        />
      </div>
    );
  }

  return <SocietiesDesk key={user.id} userId={user.id} />;
}

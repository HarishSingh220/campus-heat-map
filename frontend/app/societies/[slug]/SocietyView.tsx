"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";

import { Avatar } from "@/components/Avatar";
import { useAuth } from "@/components/AuthProvider";
import {
  EmptyPanel,
  ErrorPanel,
  InlineAlert,
  LoadingPanel,
  PermissionPanel,
  SignInNotice,
  SkeletonLines,
  StaleNotice,
} from "@/components/Feedback";
import { Stamp } from "@/components/Stamp";
import { TopicCard } from "@/components/TopicCard";
import { VerifiedSeal } from "@/components/VerifiedSeal";
import {
  claimSociety,
  followSociety,
  getSociety,
  isAbortError,
  toApiError,
  type ApiError,
} from "@/lib/api";
import { formatClock, formatDate, pluralize } from "@/lib/format";
import {
  buttonClass,
  FACT_LABEL,
  FIELD_ERROR,
  FIELD_HINT,
  FIELD_LABEL,
  FIELD_TEXTAREA,
  LINK_UNDERLINE,
  PAGE_PAD,
} from "@/lib/styles";
import { applyReactions } from "@/lib/topic-utils";
import type {
  ReactionSummary,
  Society,
  SocietyDetailResponse,
  Topic,
} from "@/lib/types";
import { useCurrentPath } from "@/lib/use-current-path";

import {
  SocietyAnalyticsPanel,
  SocietyCalendarDownload,
} from "./SocietyTools";

function safeExternalUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  try {
    const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const parsed = new URL(withScheme);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function safeMailto(email: string | null | undefined): string | null {
  if (!email) return null;
  const trimmed = email.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return null;
  return `mailto:${trimmed}`;
}

function roleStampLabel(role: Society["membership_role"]): string | null {
  if (role === "owner") return "Owner";
  if (role === "editor") return "Editor";
  if (role === "viewer") return "Member";
  return null;
}

interface DetailState {
  status: "loading" | "ready" | "error";
  detail: SocietyDetailResponse | null;
  error: ApiError | null;
  staleError: ApiError | null;
  loadedAt: number | null;
  refreshing: boolean;
}

const INITIAL_STATE: DetailState = {
  status: "loading",
  detail: null,
  error: null,
  staleError: null,
  loadedAt: null,
  refreshing: false,
};

function SocietySkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="mt-6 border-2 border-ink p-5 sm:p-6"
    >
      <span className="sr-only">Loading the society page…</span>
      <div className="h-3 w-24 bg-ink/15 motion-safe:animate-pulse" />
      <div className="mt-3 h-10 w-3/4 bg-ink/15 motion-safe:animate-pulse" />
      <SkeletonLines count={4} className="mt-4" />
    </div>
  );
}

/* --------------------------------------------------------------------------
   Follow button
   -------------------------------------------------------------------------- */

function FollowButton({
  slug,
  society,
  onUpdated,
  onUnauthorized,
}: {
  slug: string;
  society: Society;
  onUpdated: (patch: Partial<Society>) => void;
  onUnauthorized: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const following = society.following;

  const handleClick = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await followSociety(slug, !following);
      onUpdated({
        following: result.following,
        follower_count: result.follower_count,
      });
    } catch (caught) {
      const apiError = toApiError(caught);
      if (apiError.status === 401) {
        onUnauthorized();
        return;
      }
      setError(apiError.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-w-0">
      <button
        type="button"
        onClick={handleClick}
        disabled={busy}
        aria-pressed={following}
        className={buttonClass(following ? "outline" : "primary")}
      >
        {busy
          ? "Saving…"
          : following
            ? "Following — click to unfollow"
            : "Follow society"}
      </button>
      <p className="mt-1 text-sm text-faded" aria-live="polite">
        {pluralize(society.follower_count, "follower")}
        {following ? " including you" : ""}.
      </p>
      {error ? (
        <p role="alert" className="mt-1 text-sm font-bold text-stamp">
          Couldn’t update follow: {error}
        </p>
      ) : null}
    </div>
  );
}

/* --------------------------------------------------------------------------
   Claim form
   -------------------------------------------------------------------------- */

function ClaimPanel({
  slug,
  society,
  onClaimed,
  onUnauthorized,
}: {
  slug: string;
  society: Society;
  onClaimed: () => void;
  onUnauthorized: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);

  if (society.membership_role !== null) return null;

  if (society.my_claim_status === "pending" || sent) {
    return (
      <div
        role="status"
        className="mt-5 flex flex-wrap items-center gap-3 border-2 border-ink bg-newsprint-dim px-4 py-3"
      >
        <Stamp tone="faded" size="sm">
          Claim pending
        </Stamp>
        <p className="min-w-0 flex-1 text-sm leading-snug">
          Your request to help run <strong>{society.name}</strong> is with the
          copy desk. You’ll get the role once it’s approved.
        </p>
      </div>
    );
  }

  if (society.my_claim_status === "rejected" && !open) {
    return (
      <div className="mt-5 border-l-4 border-stamp pl-3">
        <p className="text-sm leading-snug">
          Your previous claim for this society wasn’t approved. If something has
          changed, you can send a new request.
        </p>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={`${buttonClass("outline", { size: "sm" })} mt-2`}
        >
          Claim this society
        </button>
      </div>
    );
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setError(null);
    const trimmed = message.trim();
    if (trimmed.length === 0) {
      setFieldError("Tell the copy desk how you’re connected to this society.");
      return;
    }
    if (trimmed.length > 1000) {
      setFieldError("Keep the message under 1,000 characters.");
      return;
    }
    setFieldError(null);
    setBusy(true);
    try {
      await claimSociety(slug, trimmed);
      setSent(true);
      setOpen(false);
      setMessage("");
      onClaimed();
    } catch (caught) {
      const apiError = toApiError(caught);
      if (apiError.status === 401) {
        onUnauthorized();
        return;
      }
      if (apiError.status === 409 && apiError.code === "claim_pending") {
        // A pending claim already exists (for example from another tab):
        // reflect the pending state instead of showing the form again.
        setSent(true);
        setOpen(false);
        setMessage("");
        onClaimed();
        return;
      }
      setError(apiError.message);
    } finally {
      setBusy(false);
    }
  };

  if (society.membership_role === null && society.my_claim_status === "approved") {
    return (
      <div
        role="status"
        className="mt-5 flex flex-wrap items-center gap-3 border-2 border-ink bg-newsprint-dim px-4 py-3"
      >
        <Stamp tone="ink" size="sm">
          Claim approved
        </Stamp>
        <p className="min-w-0 flex-1 text-sm leading-snug">
          Your claim for <strong>{society.name}</strong> has been approved.
        </p>
      </div>
    );
  }

  if (!open) {
    return (
      <div className="mt-5 flex flex-wrap items-center gap-3 border-2 border-ink border-dashed px-4 py-3">
        <div className="min-w-0 flex-1">
          <p className="font-headline text-lg font-extrabold leading-tight">
            Help run this society?
          </p>
          <p className="text-sm leading-snug text-faded">
            Owners and editors can file events for this society from the forum.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={buttonClass("outline", { size: "sm" })}
        >
          Claim this society
        </button>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="mt-5 border-2 border-ink p-4"
      aria-label="Claim this society"
    >
      <h2 className="font-headline text-xl font-extrabold leading-tight">
        Claim {society.name}
      </h2>
      <p className="mt-1 text-sm leading-snug text-faded">
        A copy-desk editor reviews every claim. Tell them who you are and how
        you’re connected to the society.
      </p>

      {error ? (
        <div className="mt-3">
          <InlineAlert>{error}</InlineAlert>
        </div>
      ) : null}

      <div className="mt-3">
        <label htmlFor="society-claim-message" className={FIELD_LABEL}>
          Your message
        </label>
        <textarea
          id="society-claim-message"
          name="message"
          value={message}
          onChange={(event) => {
            setMessage(event.target.value);
            if (fieldError) setFieldError(null);
          }}
          rows={4}
          maxLength={1000}
          disabled={busy}
          placeholder="e.g. I’m the 2026–27 secretary; the society email on file is ours."
          aria-invalid={fieldError ? true : undefined}
          aria-describedby="society-claim-hint"
          className={FIELD_TEXTAREA}
        />
        <div className="mt-1 flex items-start justify-between gap-3">
          <p
            id="society-claim-hint"
            className={fieldError ? FIELD_ERROR : FIELD_HINT}
          >
            {fieldError ??
              "Include a role, a staff email or a link that helps verify you."}
          </p>
          <span className="shrink-0 text-xs tabular-nums text-faded">
            {message.length} / 1000
          </span>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={busy}
          className={buttonClass("primary", { size: "sm" })}
        >
          {busy ? "Sending claim…" : "Send claim"}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          disabled={busy}
          className={buttonClass("outline", { size: "sm" })}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

/* --------------------------------------------------------------------------
   Society desk (loaded view)
   -------------------------------------------------------------------------- */

function SocietyDesk({ slug, userId }: { slug: string; userId: string }) {
  const { clearSession } = useAuth();
  const [state, setState] = useState<DetailState>(INITIAL_STATE);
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
          staleError: null,
          loadedAt: Date.now(),
          refreshing: false,
        });
      },
      (caught: unknown) => {
        if (!active || isAbortError(caught)) return;
        const apiError = toApiError(caught);
        if (apiError.status === 401) {
          clearSession();
          return;
        }
        setState((previous) => {
          if (previous.status === "ready" && previous.detail) {
            return { ...previous, refreshing: false, staleError: apiError };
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
  }, [slug, userId, version, clearSession]);

  const handleRefresh = useCallback(() => {
    setState((previous) => ({
      ...previous,
      refreshing: true,
      staleError: null,
    }));
    setVersion((value) => value + 1);
  }, []);

  const handleRetry = useCallback(() => {
    setState({ ...INITIAL_STATE });
    setVersion((value) => value + 1);
  }, []);

  const patchSociety = useCallback((patch: Partial<Society>) => {
    setState((previous) => {
      if (!previous.detail) return previous;
      return {
        ...previous,
        detail: {
          ...previous.detail,
          society: { ...previous.detail.society, ...patch },
        },
      };
    });
  }, []);

  const handleClaimed = useCallback(() => {
    patchSociety({ my_claim_status: "pending" });
  }, [patchSociety]);

  const handleReactionsChange = useCallback(
    (listKey: "upcoming_events" | "past_events") =>
      (topicId: string, reactions: ReactionSummary[]) => {
        setState((previous) => {
          if (!previous.detail) return previous;
          const update = (items: Topic[]) =>
            items.map((item) =>
              item.id === topicId ? applyReactions(item, reactions) : item,
            );
          return {
            ...previous,
            detail: {
              ...previous.detail,
              [listKey]: update(previous.detail[listKey]),
            },
          };
        });
      },
    [],
  );

  const handleDeleted = useCallback(
    (listKey: "upcoming_events" | "past_events") => (topicId: string) => {
      setState((previous) => {
        if (!previous.detail) return previous;
        return {
          ...previous,
          detail: {
            ...previous.detail,
            [listKey]: previous.detail[listKey].filter(
              (item) => item.id !== topicId,
            ),
          },
        };
      });
    },
    [],
  );

  if (state.status === "loading") {
    return (
      <div className={PAGE_PAD}>
        <Link
          href="/societies"
          className={`${LINK_UNDERLINE} inline-flex min-h-11 items-center text-sm font-bold`}
        >
          <span aria-hidden="true" className="mr-1.5">
            ←
          </span>
          All societies
        </Link>
        <SocietySkeleton />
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
              title="This society page isn’t available to your account."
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
            title="We couldn’t fetch this society."
            message={
              apiError?.message ??
              "Something went wrong while loading the society page. Try again in a moment."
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

  const { society, upcoming_events: upcoming, past_events: past } = state.detail;
  const role = roleStampLabel(society.membership_role);
  const website = safeExternalUrl(society.website_url);
  const instagram = safeExternalUrl(society.instagram_url);
  const linkedin = safeExternalUrl(society.linkedin_url);
  const email = safeMailto(society.contact_email);
  const socialLinks: { label: string; href: string }[] = [];
  if (website) socialLinks.push({ label: "Website", href: website });
  if (instagram) socialLinks.push({ label: "Instagram", href: instagram });
  if (linkedin) socialLinks.push({ label: "LinkedIn", href: linkedin });

  return (
    <div className={PAGE_PAD}>
      <Link
        href="/societies"
        className={`${LINK_UNDERLINE} inline-flex min-h-11 items-center text-sm font-bold`}
      >
        <span aria-hidden="true" className="mr-1.5">
          ←
        </span>
        All societies
      </Link>

      <header className="mt-2 border-b-2 border-ink pb-6">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <p className="font-body text-xs font-bold uppercase tracking-[0.2em] text-stamp">
            Society page
          </p>
          {society.verified ? <VerifiedSeal /> : null}
          {role ? (
            <Stamp tone="ink" size="sm">
              Your role: {role}
            </Stamp>
          ) : null}
          {society.my_claim_status === "pending" ? (
            <Stamp tone="faded" size="sm">
              Claim pending
            </Stamp>
          ) : null}
        </div>

        <div className="mt-3 flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 flex-1 items-start gap-4">
            <Avatar
              src={society.logo_url}
              name={society.name}
              size="lg"
              className="mt-1"
            />
            <div className="min-w-0 flex-1">
              <h1 className="break-words font-headline text-[2rem] font-black leading-[0.98] tracking-[-0.015em] text-balance sm:text-5xl">
                {society.name}
              </h1>
              {society.description ? (
                <p className="mt-3 max-w-[62ch] whitespace-pre-line break-words text-[1.05rem] leading-relaxed text-ink/90">
                  {society.description}
                </p>
              ) : (
                <p className="mt-3 text-sm italic text-faded">
                  This society hasn’t added a description yet.
                </p>
              )}
            </div>
          </div>
          <div className="sm:w-64 sm:shrink-0">
            <FollowButton
              slug={slug}
              society={society}
              onUpdated={patchSociety}
              onUnauthorized={clearSession}
            />
          </div>
        </div>

        {socialLinks.length > 0 || email ? (
          <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-ink/30 pt-4 text-sm">
            <p className={FACT_LABEL}>Find them</p>
            {socialLinks.map((link) => (
              <a
                key={link.label}
                href={link.href}
                target="_blank"
                rel="noopener noreferrer"
                className={`${LINK_UNDERLINE} inline-flex min-h-11 items-center font-bold`}
              >
                {link.label}
                <span aria-hidden="true" className="ml-1 text-xs">
                  ↗
                </span>
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            ))}
            {email ? (
              <a
                href={email}
                className={`${LINK_UNDERLINE} inline-flex min-h-11 items-center font-bold`}
              >
                Email
              </a>
            ) : null}
          </div>
        ) : null}

        <div className="mt-4 text-xs text-faded">
          Listed{" "}
          <time dateTime={society.created_at}>
            {formatDate(society.created_at)}
          </time>
          {society.verified_at
            ? ` · verified ${formatDate(society.verified_at)}`
            : ""}
        </div>

        <ClaimPanel
          slug={slug}
          society={society}
          onClaimed={handleClaimed}
          onUnauthorized={clearSession}
        />
      </header>

      {state.staleError ? (
        <div className="mt-5">
          <StaleNotice
            loadedAt={state.loadedAt}
            onRetry={handleRefresh}
            refreshing={state.refreshing}
            message="Couldn’t refresh this society page."
          />
        </div>
      ) : null}

      {society.membership_role === "owner" ||
      society.membership_role === "editor" ? (
        <SocietyAnalyticsPanel slug={slug} onUnauthorized={clearSession} />
      ) : null}

      <section
        aria-labelledby="society-upcoming-heading"
        className="mt-7 border-b-2 border-ink pb-6"
      >
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="society-upcoming-heading"
              className="font-headline text-2xl font-extrabold leading-tight sm:text-[1.75rem]"
            >
              Upcoming events
            </h2>
            <p className="mt-1 text-sm text-faded" aria-live="polite">
              {pluralize(upcoming.length, "upcoming notice")} on file
              {state.loadedAt !== null
                ? `, updated ${formatClock(state.loadedAt)}`
                : ""}
              .
            </p>
          </div>
          <div className="flex flex-wrap items-start gap-2">
            <Link
              href={`/societies/${encodeURIComponent(slug)}/calendar`}
              className={buttonClass("outline", { size: "sm" })}
            >
              Calendar page
            </Link>
            <SocietyCalendarDownload slug={slug} />
            <button
              type="button"
              onClick={handleRefresh}
              disabled={state.refreshing}
              className={buttonClass("outline", { size: "sm" })}
            >
              {state.refreshing ? "Refreshing…" : "Refresh"}
            </button>
          </div>
        </div>

        {upcoming.length === 0 ? (
          <EmptyPanel
            className="mt-5"
            stamp="Nothing ahead"
            title="No upcoming events from this society."
          >
            <p>
              When {society.name} files an event with a date still ahead, it
              will appear here.
            </p>
          </EmptyPanel>
        ) : (
          <div className="mt-3 divide-y divide-ink/40">
            {upcoming.map((topic, index) => (
              <TopicCard
                key={topic.id}
                topic={topic}
                lead={index === 0}
                currentUserId={userId}
                authLoading={false}
                onReactionsChange={handleReactionsChange("upcoming_events")}
                onDeleted={handleDeleted("upcoming_events")}
              />
            ))}
          </div>
        )}
      </section>

      <section
        aria-labelledby="society-past-heading"
        className="mt-7"
      >
        <h2
          id="society-past-heading"
          className="font-headline text-2xl font-extrabold leading-tight sm:text-[1.75rem]"
        >
          Past events
        </h2>
        <p className="mt-1 text-sm text-faded">
          {pluralize(past.length, "archived notice")} from this society.
        </p>

        {past.length === 0 ? (
          <p className="mt-5 border-2 border-ink border-dashed p-5 text-sm italic text-faded">
            Nothing in the archive yet. Finished, cancelled and completed events
            are kept here.
          </p>
        ) : (
          <div className="mt-3 divide-y divide-ink/40">
            {past.map((topic) => (
              <TopicCard
                key={topic.id}
                topic={topic}
                currentUserId={userId}
                authLoading={false}
                onReactionsChange={handleReactionsChange("past_events")}
                onDeleted={handleDeleted("past_events")}
              />
            ))}
          </div>
        )}
      </section>

      <div className="mt-8 border-t border-ink/40 pt-4 text-sm text-faded">
        <p>
          Looking for more?{" "}
          <Link href="/societies" className={LINK_UNDERLINE}>
            Browse all societies
          </Link>{" "}
          or head back to the{" "}
          <Link href="/forum" className={LINK_UNDERLINE}>
            forum
          </Link>
          .
        </p>
      </div>
    </div>
  );
}

/** Outer reader: gates the server-resolved slug on sign-in. */
export function SocietyView({ slug }: { slug: string }) {
  const { user, loading: authLoading } = useAuth();
  const currentPath = useCurrentPath(
    `/societies/${encodeURIComponent(slug || "unknown")}`,
  );

  if (!slug) {
    return (
      <div className={PAGE_PAD}>
        <ErrorPanel
          title="That society link doesn’t look right."
          message="We couldn’t read the society reference. Head back to the directory and pick a society."
        />
      </div>
    );
  }

  if (authLoading) {
    return (
      <div className={PAGE_PAD}>
        <LoadingPanel label="Checking your press pass…" lines={4} />
      </div>
    );
  }

  if (!user) {
    return (
      <div className={PAGE_PAD}>
        <SignInNotice
          className="mt-2"
          next={currentPath}
          title="Sign in to view this society"
          message="Society profiles, events, followers and claim requests are available to signed-in readers of the Chronicle."
        />
      </div>
    );
  }

  return <SocietyDesk key={`${user.id}:${slug}`} slug={slug} userId={user.id} />;
}

"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { useAuth } from "@/components/AuthProvider";
import {
  EmptyPanel,
  ErrorPanel,
  InlineAlert,
  LoadingPanel,
  SignInNotice,
  SkeletonLines,
} from "@/components/Feedback";
import { Stamp } from "@/components/Stamp";
import {
  getNotifications,
  isAbortError,
  markNotificationsRead,
  toApiError,
  type ApiError,
} from "@/lib/api";
import { PAGE_SIZE } from "@/lib/constants";
import { formatDateTime, formatRelativeTime, pluralize } from "@/lib/format";
import { notifyNotificationsChanged } from "@/lib/notifications";
import { buttonClass, FACT_LABEL, LINK_UNDERLINE, PAGE_PAD } from "@/lib/styles";
import type { AppNotification } from "@/lib/types";
import { useCurrentPath } from "@/lib/use-current-path";

interface InboxState {
  status: "loading" | "ready" | "error";
  items: AppNotification[];
  total: number;
  unread: number;
  error: ApiError | null;
  loadingMore: boolean;
  loadMoreError: ApiError | null;
}

const INITIAL_STATE: InboxState = {
  status: "loading",
  items: [],
  total: 0,
  unread: 0,
  error: null,
  loadingMore: false,
  loadMoreError: null,
};

const KIND_LABEL: Record<AppNotification["kind"], string> = {
  society_new_event: "New event",
  event_rescheduled: "Rescheduled",
  event_cancelled: "Cancelled",
  event_reminder: "Starting soon",
};

function kindCopy(item: AppNotification): string {
  switch (item.kind) {
    case "society_new_event":
      return `${item.society_name ?? "A society you follow"} filed a new event.`;
    case "event_rescheduled":
      return "An event you saved or RSVP’d to has a new date.";
    case "event_cancelled":
      return "An event you saved or RSVP’d to was cancelled.";
    case "event_reminder":
      return "An event you saved or RSVP’d to starts within the hour.";
    default:
      return "Update on an event you follow.";
  }
}

function notificationHref(item: AppNotification): string | null {
  if (item.topic_id) return `/forum/${encodeURIComponent(item.topic_id)}`;
  if (item.society_slug) {
    return `/societies/${encodeURIComponent(item.society_slug)}`;
  }
  return null;
}

function InboxSkeleton() {
  return (
    <div role="status" aria-live="polite" className="mt-6 border-2 border-ink p-5">
      <span className="sr-only">Loading your notifications…</span>
      <SkeletonLines count={5} />
    </div>
  );
}

function NotificationsMasthead({ signedIn }: { signedIn: boolean }) {
  return (
    <header className="border-b-2 border-ink pb-6">
      <div className="flex flex-wrap items-center gap-2">
        <Stamp tone="ink" size="sm">
          Inbox
        </Stamp>
        {!signedIn ? (
          <Stamp tone="faded" size="sm">
            Signed out
          </Stamp>
        ) : null}
      </div>
      <h1 className="mt-3 font-headline text-4xl font-black leading-[0.95] tracking-[-0.015em] sm:text-5xl">
        Notifications
      </h1>
      <p className="mt-3 max-w-[58ch] text-[1.05rem] leading-relaxed text-ink/90">
        New events from societies you follow, schedule changes and cancellations
        for events you saved or RSVP’d to, and reminders an hour before start.
      </p>
    </header>
  );
}

function NotificationRow({
  item,
  now,
  onRead,
}: {
  item: AppNotification;
  now: number;
  onRead: (item: AppNotification) => void;
}) {
  const unread = item.read_at === null;
  const href = notificationHref(item);

  const handleClick = () => {
    if (unread) onRead(item);
  };

  return (
    <li
      className={`flex flex-wrap items-start gap-3 px-3 py-4 ${
        unread ? "bg-newsprint-dim" : ""
      }`}
    >
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2">
          <Stamp tone={item.kind === "event_cancelled" ? "red" : "ink"} size="sm">
            {KIND_LABEL[item.kind] ?? "Update"}
          </Stamp>
          {unread ? (
            <Stamp tone="red" size="sm" tilt="right">
              New
            </Stamp>
          ) : null}
        </p>
        <p className="mt-1.5 break-words font-bold leading-snug">
          {href ? (
            <Link
              href={href}
              onClick={handleClick}
              className={`${LINK_UNDERLINE} inline-flex min-h-11 items-center`}
            >
              {item.event_name ?? "View event"}
            </Link>
          ) : (
            item.event_name ?? "Event update"
          )}
        </p>
        <p className="mt-0.5 text-sm leading-snug text-ink/90">
          {kindCopy(item)}
        </p>
        <p className="mt-1 text-xs text-faded">
          {item.society_name && item.society_slug ? (
            <>
              <Link
                href={`/societies/${encodeURIComponent(item.society_slug)}`}
                onClick={handleClick}
                className={`${LINK_UNDERLINE} font-bold`}
              >
                {item.society_name}
              </Link>
              {" · "}
            </>
          ) : null}
          <time dateTime={item.created_at}>
            {formatRelativeTime(item.created_at, now)}
          </time>
          {item.starts_at ? (
            <>
              {" · event starts "}
              <time dateTime={item.starts_at}>
                {formatDateTime(item.starts_at)}
              </time>
            </>
          ) : null}
        </p>
      </div>
      {unread ? (
        <button
          type="button"
          onClick={() => onRead(item)}
          className={buttonClass("outline", { size: "sm" })}
        >
          Mark read
        </button>
      ) : null}
    </li>
  );
}

function NotificationsDesk() {
  const [state, setState] = useState<InboxState>(INITIAL_STATE);
  const [version, setVersion] = useState(0);
  const [busyAll, setBusyAll] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setNow(Date.now());

    getNotifications({ limit: PAGE_SIZE, offset: 0 }, controller.signal).then(
      (response) => {
        if (!active) return;
        setState({
          status: "ready",
          items: response.items,
          total: response.total,
          unread: response.unread_count,
          error: null,
          loadingMore: false,
          loadMoreError: null,
        });
      },
      (caught: unknown) => {
        if (!active || isAbortError(caught)) return;
        setState((previous) => ({
          ...previous,
          status: "error",
          error: toApiError(caught),
        }));
      },
    );

    return () => {
      active = false;
      controller.abort();
    };
  }, [version]);

  const handleRetry = useCallback(() => {
    setState({ ...INITIAL_STATE, status: "loading" });
    setVersion((value) => value + 1);
  }, []);

  const markOne = useCallback(async (item: AppNotification) => {
    if (item.read_at !== null) return;
    setActionError(null);
    // Optimistic flip so the row looks read immediately.
    setState((previous) => ({
      ...previous,
      items: previous.items.map((entry) =>
        entry.id === item.id
          ? { ...entry, read_at: new Date().toISOString() }
          : entry,
      ),
      unread: Math.max(0, previous.unread - 1),
    }));
    try {
      await markNotificationsRead({ ids: [item.id] });
      notifyNotificationsChanged();
    } catch (caught) {
      setActionError(toApiError(caught).message);
      // Reload so the list matches the server again.
      setVersion((value) => value + 1);
    }
  }, []);

  const markAll = async () => {
    if (busyAll) return;
    setBusyAll(true);
    setActionError(null);
    try {
      await markNotificationsRead({ all: true });
      const stamped = new Date().toISOString();
      setState((previous) => ({
        ...previous,
        items: previous.items.map((entry) =>
          entry.read_at === null ? { ...entry, read_at: stamped } : entry,
        ),
        unread: 0,
      }));
      notifyNotificationsChanged();
    } catch (caught) {
      setActionError(toApiError(caught).message);
    } finally {
      setBusyAll(false);
    }
  };

  const handleLoadMore = async () => {
    if (state.loadingMore || state.status !== "ready") return;
    setState((previous) => ({
      ...previous,
      loadingMore: true,
      loadMoreError: null,
    }));
    try {
      const response = await getNotifications({
        limit: PAGE_SIZE,
        offset: state.items.length,
      });
      setState((previous) => {
        const existing = new Set(previous.items.map((item) => item.id));
        const fresh = response.items.filter((item) => !existing.has(item.id));
        return {
          ...previous,
          items: [...previous.items, ...fresh],
          total: response.total,
          unread: response.unread_count,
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

  const remaining = Math.max(0, state.total - state.items.length);

  return (
    <div className={PAGE_PAD}>
      <NotificationsMasthead signedIn />

      <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-headline text-2xl font-extrabold leading-tight sm:text-[1.75rem]">
            Your inbox
          </h2>
          <p className="mt-1 text-sm text-faded" aria-live="polite">
            {state.status === "ready"
              ? `${pluralize(state.total, "notification")} on file · ${state.unread} unread`
              : "Notifications will appear here."}
          </p>
        </div>
        {state.status === "ready" && state.unread > 0 ? (
          <button
            type="button"
            onClick={markAll}
            disabled={busyAll}
            className={buttonClass("outline", { size: "sm" })}
          >
            {busyAll ? "Marking…" : "Mark all read"}
          </button>
        ) : null}
      </div>

      {actionError ? <InlineAlert className="mt-3">{actionError}</InlineAlert> : null}

      {state.status === "loading" ? <InboxSkeleton /> : null}

      {state.status === "error" ? (
        <ErrorPanel
          className="mt-5"
          title="We couldn’t fetch your notifications."
          message={
            state.error?.message ??
            "Something went wrong while loading your inbox. Try again in a moment."
          }
          code={state.error?.code}
          onRetry={handleRetry}
        />
      ) : null}

      {state.status === "ready" && state.items.length === 0 ? (
        <EmptyPanel className="mt-5" stamp="Inbox empty" title="No notifications yet.">
          <p>
            Follow societies and save or RSVP to events to get reminders and
            schedule updates here.
          </p>
          <Link
            href="/societies"
            className={`${buttonClass("outline")} mt-2 inline-flex`}
          >
            Browse societies
          </Link>
        </EmptyPanel>
      ) : null}

      {state.status === "ready" && state.items.length > 0 ? (
        <>
          <ul className="mt-5 divide-y divide-ink/30 border-y-2 border-ink">
            {state.items.map((item) => (
              <NotificationRow
                key={item.id}
                item={item}
                now={now}
                onRead={(entry) => {
                  void markOne(entry);
                }}
              />
            ))}
          </ul>

          {remaining > 0 ? (
            <div className="mt-2 flex flex-col items-center gap-2 pt-4">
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
                  ? "Loading more notifications…"
                  : `Load more (${remaining} left)`}
              </button>
            </div>
          ) : (
            <p className="mt-2 pt-4 text-center text-sm italic text-faded">
              End of notifications — all {pluralize(state.total, "notification")} shown.
            </p>
          )}
        </>
      ) : null}

      <p className={`${FACT_LABEL} mt-8 text-center`}>
        Reminders are generated when you open this inbox.
      </p>
    </div>
  );
}

export function NotificationsView() {
  const { user, loading: authLoading } = useAuth();
  const currentPath = useCurrentPath("/notifications");

  if (authLoading) {
    return (
      <div className={PAGE_PAD}>
        <NotificationsMasthead signedIn={false} />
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
        <NotificationsMasthead signedIn={false} />
        <div className="mt-6 max-w-2xl">
          <SignInNotice
            next={currentPath}
            stamp="Press pass required"
            title="Sign in to see your notifications"
            message="Reminders and society updates are tied to your account. Sign in to check what’s new."
          />
        </div>
      </div>
    );
  }

  return <NotificationsDesk key={user.id} />;
}

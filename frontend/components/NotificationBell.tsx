"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { useAuth } from "@/components/AuthProvider";
import { getNotifications } from "@/lib/api";
import { NOTIFICATIONS_CHANGED_EVENT } from "@/lib/notifications";

function BellIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M6 9a6 6 0 1 1 12 0c0 3.2 1 5 2 6.2H4c1-1.2 2-3 2-6.2Z" />
      <path d="M10 19a2.2 2.2 0 0 0 4 0" />
    </svg>
  );
}

function BellForUser({ userId }: { userId: string }) {
  const pathname = usePathname();
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    let active = true;
    let controller: AbortController | null = null;

    const refresh = () => {
      controller?.abort();
      const next = new AbortController();
      controller = next;
      getNotifications({ limit: 1 }, next.signal).then(
        (response) => {
          if (active) setUnread(response.unread_count);
        },
        () => {
          // The header bell fails quietly; the inbox page shows errors.
        },
      );
    };

    refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, refresh);
    return () => {
      active = false;
      controller?.abort();
      window.removeEventListener("focus", refresh);
      window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, refresh);
    };
  }, [userId, pathname]);

  const badge = unread > 99 ? "99+" : String(unread);

  return (
    <Link
      href="/notifications"
      aria-label={
        unread > 0
          ? `Notifications, ${unread} unread`
          : "Notifications, none unread"
      }
      className="relative inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center border-2 border-ink bg-newsprint px-2 text-ink transition-colors duration-150 hover:bg-ink hover:text-newsprint"
    >
      <BellIcon />
      {unread > 0 ? (
        <span
          aria-hidden="true"
          className="absolute -top-2 -right-2 inline-flex min-h-[1.35rem] min-w-[1.35rem] items-center justify-center border-2 border-ink bg-stamp px-1 font-body text-[0.68rem] font-bold leading-none text-newsprint tabular-nums"
        >
          {badge}
        </span>
      ) : null}
    </Link>
  );
}

/** Unread notification bell for the site header. Hidden when signed out. */
export function NotificationBell() {
  const { user, loading } = useAuth();
  if (loading || !user) return null;
  return <BellForUser key={user.id} userId={user.id} />;
}

"use client";

import { useEffect, useState } from "react";

import { InlineAlert } from "@/components/Feedback";
import { Stamp } from "@/components/Stamp";
import {
  downloadSocietyAnalyticsCsv,
  downloadSocietyIcs,
  getSocietyAnalytics,
  isAbortError,
  toApiError,
  type ApiError,
} from "@/lib/api";
import { formatDate, pluralize } from "@/lib/format";
import { buttonClass, FACT_LABEL } from "@/lib/styles";
import type { SocietyAnalytics, TopicStatus } from "@/lib/types";

const STATUS_LABEL: Record<TopicStatus, string> = {
  draft: "Draft",
  published: "Published",
  cancelled: "Cancelled",
  rescheduled: "Rescheduled",
  completed: "Completed",
};

function percent(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return `${Math.round(value * 1000) / 10}%`;
}

function ratingLabel(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return value.toFixed(1);
}

/** Society-wide .ics calendar feed for any signed-in reader. */
export function SocietyCalendarDownload({ slug }: { slug: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleDownload = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const filename = await downloadSocietyIcs(slug);
      setNotice(`Calendar feed downloaded${filename ? ` as ${filename}` : ""}.`);
    } catch (caught) {
      setError(toApiError(caught).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-w-0">
      <button
        type="button"
        onClick={handleDownload}
        disabled={busy}
        className={buttonClass("outline", { size: "sm" })}
      >
        <span aria-hidden="true" className="mr-1.5">
          ▾
        </span>
        {busy ? "Preparing calendar feed…" : "Society calendar (.ics)"}
      </button>
      <p role="status" aria-live="polite" className="mt-1 text-xs text-faded">
        {notice ?? ""}
      </p>
      {error ? (
        <p
          role="alert"
          className="mt-1 border-l-4 border-stamp pl-2 text-sm font-bold leading-snug text-stamp"
        >
          Couldn’t download the calendar feed: {error}
        </p>
      ) : null}
    </div>
  );
}

type AnalyticsState =
  | { status: "loading" }
  | { status: "error"; error: ApiError }
  | { status: "ready"; analytics: SocietyAnalytics };

/**
 * Owner/editor dashboard: follower growth, engagement totals, attendance rate
 * and a per-event breakdown with CSV export.
 */
export function SocietyAnalyticsPanel({
  slug,
  onUnauthorized,
}: {
  slug: string;
  onUnauthorized: () => void;
}) {
  const [state, setState] = useState<AnalyticsState>({ status: "loading" });
  const [version, setVersion] = useState(0);
  const [csvBusy, setCsvBusy] = useState(false);
  const [csvError, setCsvError] = useState<string | null>(null);
  const [csvNotice, setCsvNotice] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    getSocietyAnalytics(slug, controller.signal).then(
      (analytics) => {
        if (!active) return;
        setState({ status: "ready", analytics });
      },
      (caught: unknown) => {
        if (!active || isAbortError(caught)) return;
        const apiError = toApiError(caught);
        if (apiError.status === 401) onUnauthorized();
        setState({ status: "error", error: apiError });
      },
    );

    return () => {
      active = false;
      controller.abort();
    };
  }, [slug, version, onUnauthorized]);

  const handleCsv = async () => {
    if (csvBusy) return;
    setCsvBusy(true);
    setCsvError(null);
    setCsvNotice(null);
    try {
      const filename = await downloadSocietyAnalyticsCsv(slug);
      setCsvNotice(`CSV downloaded${filename ? ` as ${filename}` : ""}.`);
    } catch (caught) {
      const apiError = toApiError(caught);
      if (apiError.status === 401) onUnauthorized();
      setCsvError(apiError.message);
    } finally {
      setCsvBusy(false);
    }
  };

  return (
    <section
      id="society-dashboard"
      aria-labelledby="society-dashboard-heading"
      className="mt-7 scroll-mt-6 border-2 border-ink p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2
          id="society-dashboard-heading"
          className="font-headline text-2xl font-extrabold leading-tight"
        >
          Society dashboard
        </h2>
        <Stamp tone="ink" size="sm">
          Committee only
        </Stamp>
      </div>
      <p className="mt-1 text-sm text-faded">
        Engagement across this society’s events, including co-hosted events.
      </p>

      {state.status === "loading" ? (
        <p role="status" aria-live="polite" className="mt-4 text-sm italic text-faded">
          Crunching the numbers…
        </p>
      ) : state.status === "error" ? (
        <div className="mt-4 space-y-2">
          <InlineAlert>
            {state.error.message || "Couldn’t load society analytics."}
          </InlineAlert>
          <button
            type="button"
            onClick={() => {
              setState({ status: "loading" });
              setVersion((value) => value + 1);
            }}
            className={buttonClass("outline", { size: "sm" })}
          >
            Try again
          </button>
        </div>
      ) : (
        <AnalyticsBody
          analytics={state.analytics}
          csvBusy={csvBusy}
          csvError={csvError}
          csvNotice={csvNotice}
          onCsv={handleCsv}
        />
      )}
    </section>
  );
}

function AnalyticsBody({
  analytics,
  csvBusy,
  csvError,
  csvNotice,
  onCsv,
}: {
  analytics: SocietyAnalytics;
  csvBusy: boolean;
  csvError: string | null;
  csvNotice: string | null;
  onCsv: () => void;
}) {
  const stats: { label: string; value: string }[] = [
    { label: "Followers", value: String(analytics.followers_total) },
    {
      label: "New followers (30d)",
      value: String(analytics.followers_last_30_days),
    },
    { label: "Events on file", value: String(analytics.events_total) },
    { label: "Upcoming events", value: String(analytics.events_upcoming) },
    { label: "Views", value: String(analytics.view_count) },
    { label: "Saves", value: String(analytics.save_count) },
    { label: "Going RSVPs", value: String(analytics.going_count) },
    { label: "Check-ins", value: String(analytics.checkin_count) },
    { label: "Attendance rate", value: percent(analytics.attendance_rate) },
    {
      label: "Average rating",
      value:
        analytics.rating_count > 0
          ? `${ratingLabel(analytics.average_rating)} (${pluralize(analytics.rating_count, "rating")})`
          : "—",
    },
  ];

  return (
    <>
      <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {stats.map((stat) => (
          <div key={stat.label} className="border border-ink/40 bg-newsprint-dim px-3 py-2">
            <dt className={FACT_LABEL}>{stat.label}</dt>
            <dd className="mt-0.5 font-headline text-xl font-extrabold leading-tight tabular-nums">
              {stat.value}
            </dd>
          </div>
        ))}
      </dl>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onCsv}
          disabled={csvBusy}
          className={buttonClass("outline", { size: "sm" })}
        >
          <span aria-hidden="true" className="mr-1.5">
            ▾
          </span>
          {csvBusy ? "Preparing CSV…" : "Export analytics CSV"}
        </button>
        <p role="status" aria-live="polite" className="text-xs text-faded">
          {csvNotice ?? ""}
        </p>
      </div>
      {csvError ? <InlineAlert className="mt-2">{csvError}</InlineAlert> : null}

      {analytics.events.length > 0 ? (
        <div className="mt-4 overflow-x-auto border-t border-ink/40 pt-3">
          <table className="w-full min-w-[44rem] border-collapse text-left text-sm">
            <caption className="sr-only">
              Per-event attendance and feedback summary
            </caption>
            <thead>
              <tr className="border-b border-ink/50">
                <th scope="col" className={`${FACT_LABEL} py-1.5 pr-3`}>
                  Event
                </th>
                <th scope="col" className={`${FACT_LABEL} py-1.5 pr-3 text-right`}>
                  Views
                </th>
                <th scope="col" className={`${FACT_LABEL} py-1.5 pr-3 text-right`}>
                  Saves
                </th>
                <th scope="col" className={`${FACT_LABEL} py-1.5 pr-3 text-right`}>
                  Going
                </th>
                <th scope="col" className={`${FACT_LABEL} py-1.5 pr-3 text-right`}>
                  Check-ins
                </th>
                <th scope="col" className={`${FACT_LABEL} py-1.5 pr-3 text-right`}>
                  Attendance
                </th>
                <th scope="col" className={`${FACT_LABEL} py-1.5 text-right`}>
                  Rating
                </th>
              </tr>
            </thead>
            <tbody>
              {analytics.events.map((event) => (
                <tr key={event.id} className="border-b border-ink/25 align-top">
                  <td className="max-w-[16rem] py-2 pr-3">
                    <span className="block break-words font-bold leading-snug">
                      {event.event_name}
                    </span>
                    <span className="mt-0.5 block text-xs text-faded">
                      {formatDate(event.starts_at)} ·{" "}
                      {STATUS_LABEL[event.status] ?? event.status}
                    </span>
                  </td>
                  <td className="py-2 pr-3 text-right tabular-nums">
                    {event.view_count}
                  </td>
                  <td className="py-2 pr-3 text-right tabular-nums">
                    {event.save_count}
                  </td>
                  <td className="py-2 pr-3 text-right tabular-nums">
                    {event.going_count}
                  </td>
                  <td className="py-2 pr-3 text-right tabular-nums">
                    {event.checkin_count}
                  </td>
                  <td className="py-2 pr-3 text-right tabular-nums">
                    {percent(event.attendance_rate)}
                  </td>
                  <td className="py-2 text-right tabular-nums">
                    {event.rating_count > 0
                      ? `${ratingLabel(event.average_rating)} (${event.rating_count})`
                      : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="mt-4 text-sm italic text-faded">
          No events on file yet. File an event to start collecting analytics.
        </p>
      )}
    </>
  );
}

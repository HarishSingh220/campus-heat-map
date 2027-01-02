"use client";

import Link from "next/link";
import { useState } from "react";

import { Stamp } from "@/components/Stamp";
import { clearRsvp, setRsvp, toApiError } from "@/lib/api";
import { signInPath } from "@/lib/format";
import { buttonClass, FACT_LABEL } from "@/lib/styles";
import { isEventClosed } from "@/lib/topic-utils";
import type { RsvpStatus, RsvpSummary, Topic } from "@/lib/types";

interface RsvpPanelProps {
  topic: Topic;
  signedIn: boolean;
  nextPath: string;
  onRsvpChange: (rsvp: RsvpSummary) => void;
  onRefreshNeeded: () => void;
  onUnauthorized: () => void;
}

const CHOICES: { status: RsvpStatus; label: string; hint: string }[] = [
  { status: "going", label: "Going", hint: "Count me in" },
  { status: "interested", label: "Interested", hint: "Keep me posted" },
  { status: "not_going", label: "Not going", hint: "Can’t make it" },
];

function statusSummary(rsvp: RsvpSummary): string {
  if (rsvp.my_waitlisted) {
    return "You’re on the waitlist. If a place opens up, the organizer will move you into the going list.";
  }
  if (rsvp.my_status === "going") return "You’re marked as going.";
  if (rsvp.my_status === "interested") return "You’re marked as interested.";
  if (rsvp.my_status === "not_going") return "You’ve said you can’t make it.";
  return "You haven’t replied yet.";
}

/** RSVP controls and headcounts for one event. Names stay organizer-only. */
export function RsvpPanel({
  topic,
  signedIn,
  nextPath,
  onRsvpChange,
  onRefreshNeeded,
  onUnauthorized,
}: RsvpPanelProps) {
  const [busy, setBusy] = useState<RsvpStatus | "clear" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const rsvp = topic.rsvp;
  if (!rsvp) return null;

  const closed = isEventClosed(topic);
  const full =
    topic.capacity !== null &&
    topic.capacity !== undefined &&
    rsvp.going_count >= topic.capacity &&
    rsvp.my_status !== "going";

  const choose = async (status: RsvpStatus) => {
    if (busy) return;
    setError(null);
    setNotice(null);

    if (rsvp.my_status === status) {
      setBusy("clear");
      try {
        const next = await clearRsvp(topic.id);
        if (next) {
          onRsvpChange(next);
        } else {
          onRefreshNeeded();
        }
        setNotice("Your RSVP was cleared.");
      } catch (caught) {
        const apiError = toApiError(caught);
        if (apiError.status === 401) {
          onUnauthorized();
          return;
        }
        if (apiError.status === 409 && apiError.code === "event_closed") {
          setError(
            "This event is closed, so RSVPs can’t be changed. Refreshing the notice…",
          );
          onRefreshNeeded();
        } else {
          setError(apiError.message);
        }
      } finally {
        setBusy(null);
      }
      return;
    }

    setBusy(status);
    try {
      const next = await setRsvp(topic.id, status);
      onRsvpChange(next);
      setNotice(
        next.my_waitlisted
          ? "The event is full, so you’ve been added to the waitlist."
          : statusSummary(next),
      );
    } catch (caught) {
      const apiError = toApiError(caught);
      if (apiError.status === 401) {
        onUnauthorized();
        return;
      }
      if (apiError.status === 409 && apiError.code === "event_full") {
        setError(
          "The event is full and this event doesn’t have a waitlist. Headcounts have been refreshed.",
        );
        onRefreshNeeded();
      } else if (apiError.status === 409 && apiError.code === "event_closed") {
        setError(
          "This event is closed, so RSVPs can’t be taken. Refreshing the notice…",
        );
        onRefreshNeeded();
      } else {
        setError(apiError.message);
      }
    } finally {
      setBusy(null);
    }
  };

  return (
    <section
      id="rsvp"
      aria-labelledby="rsvp-heading"
      className="mt-8 scroll-mt-6 border-t-2 border-ink pt-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2
          id="rsvp-heading"
          className="font-headline text-2xl font-extrabold leading-tight"
        >
          Who’s coming
        </h2>
        {rsvp.my_waitlisted ? (
          <Stamp tone="red" size="sm" tilt="right">
            You’re waitlisted
          </Stamp>
        ) : rsvp.my_status === "going" ? (
          <Stamp tone="red" size="sm">
            You’re going
          </Stamp>
        ) : null}
      </div>

      <dl className="mt-4 grid grid-cols-3 gap-3 border-2 border-ink p-3 text-center sm:max-w-md">
        {(
          [
            { label: "Going", value: rsvp.going_count },
            { label: "Interested", value: rsvp.interested_count },
            { label: "Waitlist", value: rsvp.waitlisted_count },
          ] as const
        ).map((item) => (
          <div key={item.label} className="min-w-0">
            <dt className={FACT_LABEL}>{item.label}</dt>
            <dd className="mt-0.5 font-headline text-2xl font-black tabular-nums leading-none">
              {item.value}
            </dd>
          </div>
        ))}
      </dl>

      {topic.capacity !== null && topic.capacity !== undefined ? (
        <p className="mt-2 text-sm leading-snug text-faded">
          {topic.capacity === 1 ? "1 place" : `${topic.capacity} places`} in
          total
          {topic.waitlist_enabled ? ", with a waitlist when full." : ", no waitlist."}
          {full ? " The event is currently full." : ""}
        </p>
      ) : null}

      {closed ? (
        <p className="mt-4 border-l-4 border-ink bg-newsprint-dim px-3 py-2 text-sm leading-snug">
          {topic.status === "cancelled"
            ? "This event was cancelled, so RSVPs are closed."
            : topic.status === "completed"
              ? "This event has already taken place. RSVPs are closed."
              : "This event has ended. RSVPs are closed."}
        </p>
      ) : signedIn ? (
        <>
          <div
            role="group"
            aria-label="Your RSVP"
            className="mt-4 grid gap-2 sm:grid-cols-3 sm:max-w-xl"
          >
            {CHOICES.map((choice) => {
              const active = rsvp.my_status === choice.status;
              const working = busy === choice.status;
              return (
                <button
                  key={choice.status}
                  type="button"
                  aria-pressed={active}
                  disabled={busy !== null}
                  onClick={() => choose(choice.status)}
                  className={`inline-flex min-h-11 flex-col items-start justify-center border-2 px-3 py-2 text-left transition-colors disabled:opacity-70 ${
                    active
                      ? "border-stamp bg-stamp text-newsprint"
                      : "border-ink bg-newsprint text-ink hover:bg-newsprint-dim"
                  }`}
                >
                  <span className="font-body text-sm font-bold uppercase tracking-[0.08em]">
                    {working
                      ? "Saving…"
                      : active
                        ? `${choice.label} ✓`
                        : choice.label}
                  </span>
                  <span
                    className={`text-xs leading-snug ${
                      active ? "text-newsprint/90" : "text-faded"
                    }`}
                  >
                    {active ? "Tap to clear" : choice.hint}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-sm leading-snug text-faded">
            Counts are public; the guest list is visible only to the organizer.
            {topic.waitlist_enabled && topic.capacity !== null
              ? " When the event is full, new RSVPs join the waitlist."
              : ""}
          </p>
        </>
      ) : (
        <div className="mt-4">
          <Link
            href={signInPath(nextPath)}
            className={buttonClass("primary", { size: "sm" })}
          >
            Sign in to RSVP
          </Link>
        </div>
      )}

      <p role="status" aria-live="polite" className="mt-3 text-sm font-bold text-ink">
        {notice ?? (error === null ? statusSummary(rsvp) : "")}
      </p>
      {error ? (
        <p role="alert" className="mt-2 border-l-4 border-stamp pl-3 text-sm font-bold leading-snug text-stamp">
          {error}
        </p>
      ) : null}
    </section>
  );
}

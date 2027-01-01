"use client";

import { useState, type FormEvent } from "react";

import { InlineAlert } from "@/components/Feedback";
import { Stamp } from "@/components/Stamp";
import { checkInToEvent, toApiError } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import {
  buttonClass,
  FIELD_HINT,
  FIELD_INPUT,
  FIELD_LABEL,
} from "@/lib/styles";
import type { Topic } from "@/lib/types";

interface CheckinPanelProps {
  topic: Topic;
  onCheckedIn: (alreadyCheckedIn: boolean) => void;
  onUnauthorized: () => void;
}

/** Attendee check-in: enter the six-digit code shared by the organizer. */
export function CheckinPanel({
  topic,
  onCheckedIn,
  onUnauthorized,
}: CheckinPanelProps) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [checkedInAt, setCheckedInAt] = useState<string | null>(null);

  const status = topic.status ?? "published";
  const openForCheckin = status === "published" || status === "rescheduled";

  if (!openForCheckin && !topic.checked_in) return null;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const trimmed = code.trim();
    if (!/^\d{6}$/.test(trimmed)) {
      setError("Enter the six-digit code from the organizer.");
      setNotice(null);
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await checkInToEvent(topic.id, trimmed);
      setCheckedInAt(result.checked_in_at);
      setNotice(
        result.already_checked_in
          ? "You were already checked in for this event."
          : "You’re checked in. Enjoy the event!",
      );
      setCode("");
      onCheckedIn(result.already_checked_in);
    } catch (caught) {
      const apiError = toApiError(caught);
      if (apiError.status === 401) {
        onUnauthorized();
        setError("Your session has expired. Sign in again to check in.");
      } else {
        setError(apiError.message);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      id="checkin"
      aria-labelledby="checkin-heading"
      className="mt-8 scroll-mt-6 border-t-2 border-ink pt-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2
          id="checkin-heading"
          className="font-headline text-2xl font-extrabold leading-tight"
        >
          Check in
        </h2>
        {topic.checkin_count > 0 ? (
          <p className="text-sm text-faded tabular-nums">
            {topic.checkin_count} checked in
          </p>
        ) : null}
      </div>

      {topic.checked_in ? (
        <div className="mt-4 border-2 border-ink bg-newsprint-dim px-4 py-3">
          <Stamp tone="red" size="sm" tilt="left">
            Checked in
          </Stamp>
          <p className="mt-2 text-sm leading-snug">
            Your attendance is recorded.
            {checkedInAt ? (
              <>
                {" "}
                Checked in at{" "}
                <time dateTime={checkedInAt}>
                  {formatDateTime(checkedInAt)}
                </time>
                .
              </>
            ) : null}
          </p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="mt-4 max-w-md">
          <label htmlFor="checkin-code" className={FIELD_LABEL}>
            Six-digit check-in code
          </label>
          <div className="mt-1 flex flex-wrap items-start gap-2">
            <input
              id="checkin-code"
              name="checkin-code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]*"
              maxLength={6}
              value={code}
              onChange={(event) => {
                setCode(event.target.value.replace(/[^0-9]/g, "").slice(0, 6));
                if (error) setError(null);
              }}
              disabled={busy}
              placeholder="123456"
              aria-invalid={error ? true : undefined}
              aria-describedby="checkin-code-hint"
              className={`${FIELD_INPUT} w-32 text-center font-bold tracking-[0.35em] tabular-nums`}
            />
            <button
              type="submit"
              disabled={busy}
              className={buttonClass("primary", { size: "sm" })}
            >
              {busy ? "Checking in…" : "Check in"}
            </button>
          </div>
          <p id="checkin-code-hint" className={FIELD_HINT}>
            The organizer shares this code at the event. Check-in opens 30
            minutes before the start and stays open until 24 hours after it
            ends.
          </p>
        </form>
      )}

      <p
        role="status"
        aria-live="polite"
        className="mt-2 text-sm font-bold text-ink"
      >
        {notice ?? ""}
      </p>
      {error ? <InlineAlert className="mt-2">{error}</InlineAlert> : null}
    </section>
  );
}

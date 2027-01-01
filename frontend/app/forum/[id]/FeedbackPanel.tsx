"use client";

import { useState, type FormEvent } from "react";

import { InlineAlert } from "@/components/Feedback";
import { Stamp } from "@/components/Stamp";
import { submitEventFeedback, toApiError } from "@/lib/api";
import {
  buttonClass,
  FIELD_HINT,
  FIELD_LABEL,
  FIELD_TEXTAREA,
} from "@/lib/styles";
import type { FeedbackSummary, MyFeedback, Topic } from "@/lib/types";

const MAX_COMMENT = 500;
const RATINGS = [1, 2, 3, 4, 5] as const;

interface FeedbackPanelProps {
  topic: Topic;
  onSaved: (next: {
    my_feedback: MyFeedback;
    feedback_summary: FeedbackSummary;
  }) => void;
  onUnauthorized: () => void;
}

function Stars({ rating }: { rating: number }) {
  const rounded = Math.round(rating);
  return (
    <span aria-hidden="true" className="text-stamp">
      {"★".repeat(rounded)}
      <span className="text-faded">{"★".repeat(Math.max(0, 5 - rounded))}</span>
    </span>
  );
}

/**
 * Post-event feedback for checked-in attendees: a 1–5 rating plus an optional
 * note. Opens once the event has ended.
 */
export function FeedbackPanel({
  topic,
  onSaved,
  onUnauthorized,
}: FeedbackPanelProps) {
  const [rating, setRating] = useState(topic.my_feedback?.rating ?? 0);
  const [comment, setComment] = useState(topic.my_feedback?.comment ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [now] = useState(Date.now);

  const ended =
    Number.isFinite(new Date(topic.ends_at).getTime()) &&
    new Date(topic.ends_at).getTime() <= now;
  const summary = topic.feedback_summary;

  if (!topic.checked_in && !topic.my_feedback) {
    // Show the summary alone if there is one; otherwise stay out of the way.
    if (summary.rating_count === 0) return null;
    return (
      <section
        id="feedback"
        aria-labelledby="feedback-heading"
        className="mt-8 scroll-mt-6 border-t-2 border-ink pt-5"
      >
        <h2
          id="feedback-heading"
          className="font-headline text-2xl font-extrabold leading-tight"
        >
          Attendee feedback
        </h2>
        <p className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <Stars rating={summary.average_rating ?? 0} />
          <span className="font-bold tabular-nums">
            {summary.average_rating?.toFixed(1) ?? "—"}
          </span>
          <span className="text-faded">
            from {summary.rating_count}{" "}
            {summary.rating_count === 1 ? "rating" : "ratings"}
          </span>
        </p>
      </section>
    );
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    if (rating < 1 || rating > 5) {
      setError("Pick a rating from 1 to 5 stars.");
      setNotice(null);
      return;
    }
    const trimmed = comment.trim();
    if (trimmed.length > MAX_COMMENT) {
      setError(`Keep your note under ${MAX_COMMENT} characters.`);
      setNotice(null);
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await submitEventFeedback(topic.id, {
        rating,
        comment: trimmed.length > 0 ? trimmed : null,
      });
      onSaved({
        my_feedback: {
          rating: response.feedback.rating,
          comment: response.feedback.comment,
          updated_at: response.feedback.updated_at,
        },
        feedback_summary: response.feedback_summary,
      });
      setNotice("Thanks — your feedback is on file.");
    } catch (caught) {
      const apiError = toApiError(caught);
      if (apiError.status === 401) {
        onUnauthorized();
        setError("Your session has expired. Sign in again to leave feedback.");
      } else {
        setError(apiError.message);
      }
    } finally {
      setBusy(false);
    }
  };

  const existing = topic.my_feedback;

  return (
    <section
      id="feedback"
      aria-labelledby="feedback-heading"
      className="mt-8 scroll-mt-6 border-t-2 border-ink pt-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2
          id="feedback-heading"
          className="font-headline text-2xl font-extrabold leading-tight"
        >
          {existing ? "Your feedback" : "Leave feedback"}
        </h2>
        {summary.rating_count > 0 ? (
          <p className="flex items-center gap-2 text-sm text-faded">
            <Stars rating={summary.average_rating ?? 0} />
            <span className="tabular-nums">
              {summary.average_rating?.toFixed(1) ?? "—"} ·{" "}
              {summary.rating_count}{" "}
              {summary.rating_count === 1 ? "rating" : "ratings"}
            </span>
          </p>
        ) : null}
      </div>

      {!ended ? (
        <p className="mt-3 text-sm italic text-faded">
          Feedback opens after the event ends. Check back then.
        </p>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="mt-4 max-w-xl">
          {existing ? (
            <p className="mb-3">
              <Stamp tone="ink" size="sm">
                Submitted
              </Stamp>
            </p>
          ) : null}
          <fieldset>
            <legend className={FIELD_LABEL}>Rating</legend>
            <div className="mt-1 flex flex-wrap gap-2">
              {RATINGS.map((value) => {
                const active = rating === value;
                return (
                  <label
                    key={value}
                    className={`inline-flex min-h-11 cursor-pointer items-center gap-1 border-2 px-3 font-body text-sm font-bold transition-colors ${
                      active
                        ? "border-ink bg-stamp text-newsprint shadow-chip"
                        : "border-ink/50 bg-newsprint text-ink hover:border-ink hover:bg-newsprint-dim"
                    }`}
                  >
                    <input
                      type="radio"
                      name="feedback-rating"
                      value={value}
                      checked={active}
                      onChange={() => {
                        setRating(value);
                        if (error) setError(null);
                      }}
                      disabled={busy}
                      className="sr-only"
                    />
                    <span aria-hidden="true">★</span>
                    <span className="tabular-nums">{value}</span>
                    <span className="sr-only">
                      {value === 1 ? "star" : "stars"}
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <label
            htmlFor="feedback-comment"
            className={`${FIELD_LABEL} mt-4 block`}
          >
            Note for the organizers (optional)
          </label>
          <textarea
            id="feedback-comment"
            name="feedback-comment"
            value={comment}
            onChange={(event) => {
              setComment(event.target.value);
              if (error) setError(null);
            }}
            rows={3}
            maxLength={MAX_COMMENT}
            disabled={busy}
            className={FIELD_TEXTAREA}
          />
          <div className="mt-1 flex items-center justify-between gap-3">
            <p className={FIELD_HINT}>
              Shown only to the event’s organizers.
            </p>
            <span className="text-xs tabular-nums text-faded">
              {comment.length} / {MAX_COMMENT}
            </span>
          </div>

          <button
            type="submit"
            disabled={busy}
            className={`${buttonClass("primary", { size: "sm" })} mt-3`}
          >
            {busy
              ? "Saving…"
              : existing
                ? "Update feedback"
                : "Submit feedback"}
          </button>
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

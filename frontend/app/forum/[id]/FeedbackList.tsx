"use client";

import { useEffect, useState } from "react";

import { Avatar } from "@/components/Avatar";
import { InlineAlert } from "@/components/Feedback";
import { VerifiedSeal } from "@/components/VerifiedSeal";
import { getEventFeedback, isAbortError, toApiError, type ApiError } from "@/lib/api";
import { formatDateTime, pluralize } from "@/lib/format";
import type { FeedbackListItem } from "@/lib/types";

interface FeedbackListProps {
  topicId: string;
  onUnauthorized: () => void;
}

type ListState =
  | { status: "loading" }
  | { status: "error"; error: ApiError }
  | { status: "ready"; items: FeedbackListItem[]; total: number };

/** Organizer-only view of attendee ratings and notes. */
export function FeedbackList({ topicId, onUnauthorized }: FeedbackListProps) {
  const [state, setState] = useState<ListState>({ status: "loading" });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    getEventFeedback(topicId).then(
      (response) => {
        if (!active) return;
        setState({ status: "ready", items: response.items, total: response.total });
      },
      (caught: unknown) => {
        if (!active || isAbortError(caught)) return;
        const apiError = toApiError(caught);
        if (apiError.status === 401) {
          onUnauthorized();
        }
        setState({ status: "error", error: apiError });
      },
    );

    return () => {
      active = false;
      controller.abort();
    };
  }, [topicId, version, onUnauthorized]);

  return (
    <div className="mt-5 border-t border-ink/40 pt-4">
      <h3 className="font-headline text-lg font-extrabold leading-tight">
        Attendee feedback
      </h3>

      {state.status === "loading" ? (
        <p
          role="status"
          aria-live="polite"
          className="mt-2 text-sm italic text-faded"
        >
          Loading feedback…
        </p>
      ) : state.status === "error" ? (
        <div className="mt-2 space-y-2">
          <InlineAlert>
            {state.error.message || "Couldn’t load attendee feedback."}
          </InlineAlert>
          <button
            type="button"
            onClick={() => {
              setState({ status: "loading" });
              setVersion((value) => value + 1);
            }}
            className="inline-flex min-h-11 items-center border-2 border-ink px-3 text-sm font-bold hover:bg-newsprint-dim"
          >
            Try again
          </button>
        </div>
      ) : state.items.length === 0 ? (
        <p className="mt-2 text-sm italic text-faded">
          No feedback yet. Checked-in attendees can leave a rating once the
          event has ended.
        </p>
      ) : (
        <>
          <p className="mt-2 text-sm text-faded">
            {pluralize(state.total, "response")} from checked-in attendees.
          </p>
          <ul className="mt-3 divide-y divide-ink/30 border-t border-ink/30">
            {state.items.map((item, index) => (
              <li
                key={`${item.user.id}-${item.updated_at ?? item.created_at ?? index}`}
                className="flex flex-wrap items-start gap-3 py-3"
              >
                <Avatar
                  src={item.user.avatar_url}
                  name={item.user.display_name}
                  size="sm"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="break-words font-bold">
                      {item.user.display_name}
                    </span>
                    {item.user.is_verified ? <VerifiedSeal /> : null}
                    <span
                      aria-label={`${item.rating} out of 5 stars`}
                      className="text-stamp"
                    >
                      {"★".repeat(Math.max(0, Math.min(5, item.rating)))}
                      <span className="text-faded">
                        {"★".repeat(Math.max(0, 5 - Math.min(5, item.rating)))}
                      </span>
                    </span>
                  </div>
                  {item.comment ? (
                    <p className="mt-1 whitespace-pre-line break-words text-sm leading-snug text-ink/90">
                      {item.comment}
                    </p>
                  ) : null}
                  {item.updated_at || item.created_at ? (
                    <p className="mt-1 text-xs text-faded">
                      {item.updated_at ? "Updated " : "Left "}
                      <time dateTime={item.updated_at ?? item.created_at ?? undefined}>
                        {formatDateTime(
                          (item.updated_at ?? item.created_at) as string,
                        )}
                      </time>
                    </p>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

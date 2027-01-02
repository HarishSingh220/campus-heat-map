"use client";

import { useEffect, useState } from "react";

import { Avatar } from "@/components/Avatar";
import {
  EmptyPanel,
  LoadingPanel,
  PermissionPanel,
} from "@/components/Feedback";
import { Stamp } from "@/components/Stamp";
import { VerifiedSeal } from "@/components/VerifiedSeal";
import { getAttendees, isAbortError, toApiError, type ApiError } from "@/lib/api";
import { formatDateTime, pluralize } from "@/lib/format";
import { buttonClass, FACT_LABEL } from "@/lib/styles";
import type { Attendee, RsvpStatus } from "@/lib/types";

interface AttendeeListProps {
  topicId: string;
  onUnauthorized: () => void;
}

type AttendeeState =
  | { status: "loading" }
  | { status: "error"; error: ApiError }
  | { status: "ready"; items: Attendee[]; total: number };

const STATUS_LABEL: Record<RsvpStatus, string> = {
  going: "Going",
  interested: "Interested",
  not_going: "Not going",
};

/** Organizer-only guest list. Never mounted for readers without permission. */
export function AttendeeList({ topicId, onUnauthorized }: AttendeeListProps) {
  const [state, setState] = useState<AttendeeState>({ status: "loading" });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    getAttendees(topicId, controller.signal).then(
      (response) => {
        if (!active) return;
        setState({
          status: "ready",
          items: response.items,
          total: response.total,
        });
      },
      (caught: unknown) => {
        if (!active || isAbortError(caught)) return;
        const apiError = toApiError(caught);
        if (apiError.status === 401) {
          onUnauthorized();
          return;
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
    <section
      id="attendees"
      aria-labelledby="attendees-heading"
      className="mt-8 scroll-mt-6 border-t-2 border-ink pt-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2
          id="attendees-heading"
          className="font-headline text-2xl font-extrabold leading-tight"
        >
          Guest list
        </h2>
        <Stamp tone="ink" size="sm">
          Organizer only
        </Stamp>
      </div>
      <p className={FACT_LABEL + " mt-2"}>
        Visible only to you and the event’s organizers.
      </p>

      {state.status === "loading" ? (
        <LoadingPanel
          className="mt-4"
          label="Pulling the guest list…"
          lines={3}
        />
      ) : null}

      {state.status === "error" ? (
        state.error.status === 403 ? (
          <PermissionPanel
            className="mt-4"
            stamp="Organizer only"
            title="The guest list is restricted to organizers."
          >
            <p>
              Only the event’s organizers can see who has responded. You can
              still see public headcounts on the notice.
            </p>
          </PermissionPanel>
        ) : state.error.status === 404 ? (
          <EmptyPanel
            className="mt-4"
            stamp="Not found"
            title="This event no longer has a guest list."
          >
            <p>The notice may have been taken down.</p>
          </EmptyPanel>
        ) : (
          <div
            role="alert"
            className="mt-4 border-2 border-stamp p-4 text-sm leading-relaxed"
          >
            <p className="font-bold text-stamp">
              Couldn’t load the guest list.
            </p>
            <p className="mt-1">{state.error.message}</p>
            <button
              type="button"
              onClick={() => {
                setState({ status: "loading" });
                setVersion((value) => value + 1);
              }}
              className={`${buttonClass("outline", { size: "sm" })} mt-3`}
            >
              Try again
            </button>
          </div>
        )
      ) : null}

      {state.status === "ready" ? (
        state.items.length === 0 ? (
          <p className="mt-4 border-t border-ink/30 pt-4 text-sm italic text-faded">
            No one has RSVP’d yet. Responses will appear here as they come in.
          </p>
        ) : (
          <>
            <p className="mt-3 text-sm text-faded" aria-live="polite">
              {pluralize(state.total, "response")} so far.
            </p>
            <ul className="mt-3 divide-y divide-ink/30 border-t border-ink/30">
              {state.items.map((attendee, index) => (
                <li
                  key={`${attendee.user.id}-${attendee.created_at}-${index}`}
                  className="flex flex-wrap items-start gap-3 py-3"
                >
                  <Avatar
                    src={attendee.user.avatar_url}
                    name={attendee.user.display_name}
                    size="sm"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="font-bold break-words">
                        {attendee.user.display_name}
                      </span>
                      {attendee.user.is_verified ? <VerifiedSeal /> : null}
                      <Stamp
                        tone={
                          attendee.status === "going"
                            ? "red"
                            : attendee.status === "interested"
                              ? "ink"
                              : "faded"
                        }
                        size="sm"
                      >
                        {STATUS_LABEL[attendee.status] ?? attendee.status}
                      </Stamp>
                      {attendee.waitlisted ? (
                        <Stamp tone="red" size="sm" tilt="right">
                          Waitlisted
                        </Stamp>
                      ) : null}
                      {attendee.checked_in ? (
                        <Stamp tone="ink" size="sm">
                          <span aria-hidden="true">✓</span>
                          Checked in
                        </Stamp>
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-xs text-faded">
                      Responded{" "}
                      <time dateTime={attendee.created_at}>
                        {formatDateTime(attendee.created_at)}
                      </time>
                      {attendee.checked_in_at ? (
                        <>
                          {" · checked in "}
                          <time dateTime={attendee.checked_in_at}>
                            {formatDateTime(attendee.checked_in_at)}
                          </time>
                        </>
                      ) : null}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )
      ) : null}
    </section>
  );
}


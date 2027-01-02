"use client";

import Link from "next/link";
import { useState } from "react";

import { Avatar } from "@/components/Avatar";
import { DeleteControl } from "@/components/DeleteControl";
import { EventDateBlock } from "@/components/EventDateBlock";
import { ReactionBar } from "@/components/ReactionBar";
import { SaveButton } from "@/components/SaveButton";
import { Stamp } from "@/components/Stamp";
import { TopicStatusStamp } from "@/components/TopicStatusStamp";
import { VerifiedSeal } from "@/components/VerifiedSeal";
import { deleteTopic } from "@/lib/api";
import {
  formatDate,
  formatZonedDateTime,
  getEventTiming,
  pluralize,
} from "@/lib/format";
import { FACT_LABEL, LINK_UNDERLINE } from "@/lib/styles";
import type { ReactionSummary, Topic } from "@/lib/types";

interface TopicCardProps {
  topic: Topic;
  lead?: boolean;
  currentUserId: string | null;
  authLoading: boolean;
  onReactionsChange: (topicId: string, reactions: ReactionSummary[]) => void;
  onDeleted: (topicId: string) => void;
  onSaveChange?: (
    topicId: string,
    next: { saved: boolean; save_count: number },
  ) => void;
}

/** A forum notice set like a newspaper article with a reactions rail. */
export function TopicCard({
  topic,
  lead = false,
  currentUserId,
  authLoading,
  onReactionsChange,
  onDeleted,
  onSaveChange,
}: TopicCardProps) {
  const isOwn = currentUserId !== null && currentUserId === topic.author.id;
  const canDelete = topic.permissions?.can_delete ?? isOwn;
  const detailPath = `/forum/${topic.id}`;
  const timing = getEventTiming(
    topic.starts_at,
    topic.ends_at,
    topic.all_day,
    topic.timezone,
  );
  const status = topic.status ?? "published";
  const rsvp = topic.rsvp;
  const societyRef = topic.society_ref ?? null;
  const [saveOverride, setSaveOverride] = useState<{
    topicId: string;
    saved: boolean;
    save_count: number;
  } | null>(null);
  const savedByMe =
    saveOverride && saveOverride.topicId === topic.id
      ? saveOverride.saved
      : topic.saved_by_me;
  const saveCount =
    saveOverride && saveOverride.topicId === topic.id
      ? saveOverride.save_count
      : topic.save_count;

  return (
    <article className="border-2 border-ink bg-newsprint-dim/35 p-5 sm:p-7">
      <div className="grid gap-7 lg:grid-cols-[minmax(0,1fr)_250px] lg:gap-8">
        <div className="min-w-0">
          <div className="flex items-start gap-4">
            <EventDateBlock
              startsAt={topic.starts_at}
              endsAt={topic.ends_at}
              allDay={topic.all_day}
              timeZone={topic.timezone}
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                {societyRef ? (
                  <Link
                    href={`/societies/${encodeURIComponent(societyRef.slug)}`}
                    className={`font-body text-xs font-bold uppercase tracking-[0.16em] text-stamp ${LINK_UNDERLINE}`}
                  >
                    {societyRef.name}
                  </Link>
                ) : (
                  <p className="font-body text-xs font-bold uppercase tracking-[0.16em] text-stamp">
                    {topic.society}
                  </p>
                )}
                {societyRef?.verified ? <VerifiedSeal /> : null}
                {lead ? (
                  <Stamp tone="ink" size="sm">
                    Lead notice
                  </Stamp>
                ) : null}
                <TopicStatusStamp status={status} tilt={lead ? "right" : "none"} />
                {topic.rescheduled_from && status !== "rescheduled" ? (
                  <Stamp tone="red" size="sm" tilt={lead ? "right" : "none"}>
                    Rescheduled
                  </Stamp>
                ) : null}
              </div>

              <h2
                className={`mt-2 break-words font-headline font-extrabold leading-[1.04] tracking-[-0.01em] text-balance ${
                  lead
                    ? "text-[1.75rem] sm:text-[2.5rem]"
                    : "text-[1.5rem] sm:text-[1.95rem]"
                }`}
              >
                <Link
                  href={detailPath}
                  className="decoration-stamp decoration-2 underline-offset-[6px] hover:underline focus-visible:underline"
                >
                  {topic.event_name}
                </Link>
              </h2>
            </div>
          </div>

          {topic.cover_image_url ? (
            <Link
              href={detailPath}
              className="mt-5 block border-2 border-ink bg-newsprint-dim"
            >
              {/* Signed storage URLs rotate, so next/image can't be configured ahead of time. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={topic.cover_image_url}
                alt={`${topic.event_name} cover photo`}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                className="max-h-64 w-full object-cover"
              />
            </Link>
          ) : null}

          {status === "cancelled" && topic.cancelled_reason ? (
            <p className="mt-3 border-l-4 border-stamp pl-3 text-sm font-bold leading-snug text-stamp">
              Cancelled: {topic.cancelled_reason}
            </p>
          ) : null}

          <p
            className={`mt-5 whitespace-pre-line break-words text-base leading-relaxed text-ink/90 ${
              lead ? "line-clamp-5" : "line-clamp-4"
            }`}
          >
            {topic.description}
          </p>

          {topic.pinned_update ? (
            <div className="mt-3 border-l-4 border-ink bg-newsprint-dim px-3 py-2">
              <Stamp tone="ink" size="sm">
                Pinned update
              </Stamp>
              <p className="mt-1.5 line-clamp-2 whitespace-pre-line break-words text-sm leading-snug text-ink/90">
                {topic.pinned_update}
              </p>
            </div>
          ) : null}

          <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-3 text-sm">
            <Avatar
              src={topic.author.avatar_url}
              name={topic.author.display_name}
              size="sm"
            />
            <span>
              By <span className="font-bold">{topic.author.display_name}</span>
            </span>
            {topic.author.is_verified ? <VerifiedSeal /> : null}
            <span aria-hidden="true" className="text-faded">
              /
            </span>
            <time dateTime={topic.created_at} className="text-faded">
              {formatDate(topic.created_at)}
            </time>
          </div>

          {rsvp ? (
            <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-sm text-ink/90">
              <span className="font-bold tabular-nums">
                {rsvp.going_count} going
              </span>
              <span aria-hidden="true" className="text-faded">
                /
              </span>
              <span className="tabular-nums">
                {rsvp.interested_count} interested
              </span>
              {rsvp.waitlisted_count > 0 ? (
                <>
                  <span aria-hidden="true" className="text-faded">
                    /
                  </span>
                  <span className="tabular-nums">
                    {rsvp.waitlisted_count} waitlisted
                  </span>
                </>
              ) : null}
              {rsvp.my_status === "going" ? (
                <Stamp tone="red" size="sm">
                  You’re going
                </Stamp>
              ) : null}
              {rsvp.my_status === "interested" ? (
                <Stamp tone="ink" size="sm">
                  Interested
                </Stamp>
              ) : null}
              {rsvp.my_waitlisted ? (
                <Stamp tone="red" size="sm" tilt="right">
                  Waitlisted
                </Stamp>
              ) : null}
            </p>
          ) : null}

          <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-5 border-t border-ink/30 pt-5 text-base">
            <div className="min-w-0">
              <dt className={FACT_LABEL}>Host</dt>
              <dd className="mt-0.5 break-words leading-snug">{topic.host}</dd>
            </div>
            <div className="min-w-0">
              <dt className={FACT_LABEL}>Society</dt>
              <dd className="mt-0.5 break-words leading-snug">
                {societyRef ? (
                  <Link
                    href={`/societies/${encodeURIComponent(societyRef.slug)}`}
                    className={`${LINK_UNDERLINE} font-bold`}
                  >
                    {societyRef.name}
                  </Link>
                ) : (
                  topic.society
                )}
              </dd>
            </div>
            <div className="col-span-2 min-w-0">
              <dt className={FACT_LABEL}>When</dt>
              <dd className="mt-0.5 break-words leading-snug">
                {timing.valid ? (
                  <>
                    <span className="block">{timing.dateLabel}</span>
                    <span className="block text-faded">{timing.timeLabel}</span>
                    {topic.rescheduled_from ? (
                      <span className="mt-0.5 block text-sm italic text-faded">
                        Originally set for{" "}
                        {formatZonedDateTime(
                          topic.rescheduled_from,
                          topic.timezone,
                        )}
                        .
                      </span>
                    ) : null}
                  </>
                ) : (
                  "Date to be confirmed"
                )}
              </dd>
            </div>
            <div className="col-span-2 min-w-0">
              <dt className={FACT_LABEL}>Where</dt>
              <dd className="mt-0.5 break-words leading-snug">
                {topic.location.name}
              </dd>
            </div>
          </dl>
        </div>

        <aside className="flex min-w-0 flex-col gap-4 border-t border-ink/30 pt-5 lg:border-t-0 lg:border-l lg:pl-7 lg:pt-0">
          <SaveButton
            topicId={topic.id}
            saved={savedByMe}
            saveCount={saveCount}
            signedIn={currentUserId !== null && !authLoading}
            nextPath={detailPath}
            size="sm"
            onChange={(next) => {
              setSaveOverride({
                topicId: topic.id,
                saved: next.saved,
                save_count: next.save_count,
              });
              onSaveChange?.(topic.id, next);
            }}
          />
          <p className={FACT_LABEL}>Reactions</p>
          <ReactionBar
            variant="compact"
            topicId={topic.id}
            reactions={topic.reactions}
            myReactions={topic.my_reactions}
            signedIn={currentUserId !== null}
            authLoading={authLoading}
            nextPath={detailPath}
            onChange={(reactions) => onReactionsChange(topic.id, reactions)}
          />

          <div className="mt-auto flex flex-wrap items-start justify-between gap-3 border-t border-ink/30 pt-4">
            <Link
              href={`${detailPath}#comments`}
              className={`${LINK_UNDERLINE} inline-flex min-h-11 items-center text-sm font-bold`}
            >
              {pluralize(topic.comment_count, "comment")}
            </Link>
            {canDelete ? (
              <DeleteControl
                label="Delete notice"
                confirmLabel="Confirm delete"
                cancelLabel="Keep notice"
                question="Remove this notice?"
                busyLabel="Deleting…"
                onDelete={async () => {
                  await deleteTopic(topic.id);
                  onDeleted(topic.id);
                }}
              />
            ) : null}
          </div>
        </aside>
      </div>
    </article>
  );
}

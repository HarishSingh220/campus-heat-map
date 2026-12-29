"use client";

import Link from "next/link";

import { Avatar } from "@/components/Avatar";
import { DeleteControl } from "@/components/DeleteControl";
import { ReactionBar } from "@/components/ReactionBar";
import { Stamp } from "@/components/Stamp";
import { VerifiedSeal } from "@/components/VerifiedSeal";
import { deleteTopic } from "@/lib/api";
import { formatDate, pluralize } from "@/lib/format";
import { FACT_LABEL, LINK_UNDERLINE } from "@/lib/styles";
import type { ReactionSummary, Topic } from "@/lib/types";

interface TopicCardProps {
  topic: Topic;
  lead?: boolean;
  currentUserId: string | null;
  authLoading: boolean;
  onReactionsChange: (topicId: string, reactions: ReactionSummary[]) => void;
  onDeleted: (topicId: string) => void;
}

/** A forum notice set like a newspaper article with a reactions rail. */
export function TopicCard({
  topic,
  lead = false,
  currentUserId,
  authLoading,
  onReactionsChange,
  onDeleted,
}: TopicCardProps) {
  const isOwn = currentUserId !== null && currentUserId === topic.author.id;
  const detailPath = `/forum/${topic.id}`;

  return (
    <article className="border-b border-ink/50 py-6 first:pt-5">
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_250px] lg:gap-7">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <p className="font-body text-xs font-bold uppercase tracking-[0.16em] text-stamp">
              {topic.society}
            </p>
            {lead ? (
              <Stamp tone="ink" size="sm">
                Lead notice
              </Stamp>
            ) : null}
          </div>

          <h2
            className={`mt-2 break-words font-headline font-extrabold leading-[1.04] tracking-[-0.01em] text-balance ${
              lead
                ? "text-[1.9rem] sm:text-[2.5rem]"
                : "text-[1.6rem] sm:text-[1.95rem]"
            }`}
          >
            <Link
              href={detailPath}
              className="decoration-stamp decoration-2 underline-offset-[6px] hover:underline focus-visible:underline"
            >
              {topic.event_name}
            </Link>
          </h2>

          <p
            className={`mt-3 whitespace-pre-line break-words leading-relaxed text-ink/90 ${
              lead ? "line-clamp-4 text-[1.03rem]" : "line-clamp-3"
            }`}
          >
            {topic.description}
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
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

          <dl className="mt-4 grid grid-cols-2 gap-x-5 gap-y-3 border-t border-ink/30 pt-3 text-[0.95rem] sm:grid-cols-3">
            <div className="min-w-0">
              <dt className={FACT_LABEL}>Host</dt>
              <dd className="mt-0.5 break-words leading-snug">{topic.host}</dd>
            </div>
            <div className="min-w-0">
              <dt className={FACT_LABEL}>Society</dt>
              <dd className="mt-0.5 break-words leading-snug">
                {topic.society}
              </dd>
            </div>
            <div className="col-span-2 min-w-0 sm:col-span-1">
              <dt className={FACT_LABEL}>Where</dt>
              <dd className="mt-0.5 break-words leading-snug">
                {topic.location.name}
              </dd>
            </div>
          </dl>
        </div>

        <aside className="flex min-w-0 flex-col gap-3 lg:border-l lg:border-ink/30 lg:pl-6">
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

          <div className="mt-auto flex flex-wrap items-start justify-between gap-3 border-t border-ink/30 pt-3">
            <Link
              href={`${detailPath}#comments`}
              className={`${LINK_UNDERLINE} inline-flex min-h-11 items-center text-sm font-bold`}
            >
              {pluralize(topic.comment_count, "comment")}
            </Link>
            {isOwn ? (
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

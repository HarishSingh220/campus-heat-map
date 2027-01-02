"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useState,
  type FormEvent,
} from "react";

import { Avatar } from "@/components/Avatar";
import { useAuth } from "@/components/AuthProvider";
import { DeleteControl } from "@/components/DeleteControl";
import { EventDateBlock } from "@/components/EventDateBlock";
import {
  EmptyPanel,
  ErrorPanel,
  InlineAlert,
  LoadingPanel,
  PermissionPanel,
  SignInNotice,
  SkeletonLines,
  StaleNotice,
} from "@/components/Feedback";
import { ReactionBar } from "@/components/ReactionBar";
import { Stamp } from "@/components/Stamp";
import { TopicStatusStamp } from "@/components/TopicStatusStamp";
import { VerifiedSeal } from "@/components/VerifiedSeal";
import {
  createComment,
  deleteComment,
  deleteTopic,
  getTopic,
  isAbortError,
  toApiError,
  type ApiError,
} from "@/lib/api";
import { LIMITS } from "@/lib/constants";
import {
  formatCoordinates,
  formatDateTime,
  formatZonedDateTime,
  getEventTiming,
  pluralize,
  signInPath,
  timeZoneLabel,
} from "@/lib/format";
import {
  buttonClass,
  FACT_LABEL,
  FIELD_HINT,
  FIELD_LABEL,
  FIELD_TEXTAREA,
  LINK_UNDERLINE,
  PAGE_PAD,
} from "@/lib/styles";
import { applyReactions } from "@/lib/topic-utils";
import { useCurrentPath } from "@/lib/use-current-path";
import type { Comment, ReactionSummary, RsvpSummary, Topic } from "@/lib/types";
import { useUnsavedChangesWarning } from "@/lib/use-unsaved-warning";

import { EventGallery } from "@/components/EventGallery";
import { SaveButton } from "@/components/SaveButton";

import { AttendeeList } from "./AttendeeList";
import { CalendarDownload } from "./CalendarDownload";
import { CheckinPanel } from "./CheckinPanel";
import { FeedbackPanel } from "./FeedbackPanel";
import { OrganizerPanel } from "./OrganizerPanel";
import { RsvpPanel } from "./RsvpPanel";

interface DetailState {
  status: "loading" | "ready" | "error";
  topic: Topic | null;
  comments: Comment[];
  error: ApiError | null;
  loadedAt: number | null;
  staleError: ApiError | null;
  refreshing: boolean;
}

const INITIAL_STATE: DetailState = {
  status: "loading",
  topic: null,
  comments: [],
  error: null,
  loadedAt: null,
  staleError: null,
  refreshing: false,
};

function DetailSkeleton() {
  return (
    <div role="status" aria-live="polite" className="space-y-6">
      <span className="sr-only">Loading this notice…</span>
      <div className="space-y-3 border-b-2 border-ink pb-6">
        <div className="h-3 w-36 bg-ink/15 motion-safe:animate-pulse" />
        <div className="h-10 w-11/12 bg-ink/15 motion-safe:animate-pulse sm:w-4/5" />
        <div className="h-10 w-2/3 bg-ink/15 motion-safe:animate-pulse sm:w-1/2" />
        <SkeletonLines count={2} className="max-w-md pt-2" />
      </div>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,19rem)] lg:gap-10">
        <LoadingPanel label="Setting the notice in type…" lines={7} />
        <div className="border-2 border-ink p-5 lg:border-0 lg:p-0">
          <div className="h-4 w-28 bg-ink/15 motion-safe:animate-pulse" />
          <SkeletonLines count={5} className="mt-4" />
        </div>
      </div>
    </div>
  );
}

function CommentComposer({
  topicId,
  onPosted,
}: {
  topicId: string;
  onPosted: (comment: Comment) => void;
}) {
  const [body, setBody] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);
  useUnsavedChangesWarning(body.trim().length > 0);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    setSessionExpired(false);

    const trimmed = body.trim();
    if (trimmed.length === 0) {
      setError("Write a comment before posting it.");
      return;
    }
    if (trimmed.length > LIMITS.comment) {
      setError(
        `Comments can be up to ${LIMITS.comment.toLocaleString("en-GB")} characters long.`,
      );
      return;
    }

    setSubmitting(true);
    try {
      const comment = await createComment(topicId, { body: trimmed });
      onPosted(comment);
      setBody("");
      setSubmitting(false);
    } catch (caught) {
      const apiError = toApiError(caught);
      setSessionExpired(apiError.status === 401);
      setError(
        apiError.status === 401
          ? "Your session has expired. Sign in again to post your comment."
          : apiError.message,
      );
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="mt-4">
      <label htmlFor="comment-body" className={FIELD_LABEL}>
        Add a comment
      </label>
      <textarea
        id="comment-body"
        name="comment"
        rows={4}
        value={body}
        onChange={(event) => {
          setBody(event.target.value);
          if (error) setError(null);
        }}
        maxLength={LIMITS.comment}
        placeholder="Share a question, a meeting point or a heads-up…"
        autoComplete="off"
        disabled={submitting}
        aria-invalid={error ? true : undefined}
        aria-describedby="comment-body-hint"
        className={FIELD_TEXTAREA}
      />
      <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p id="comment-body-hint" className={`${FIELD_HINT} mt-0!`}>
          Be useful and be kind. Line breaks are kept.
        </p>
        <span className="text-xs tabular-nums text-faded">
          {body.length} / {LIMITS.comment}
        </span>
      </div>
      {error ? (
        <div className="mt-2 space-y-2">
          <InlineAlert>{error}</InlineAlert>
          {sessionExpired ? (
            <Link
              href={signInPath("/forum")}
              className={buttonClass("outline", { size: "sm" })}
            >
              Sign in again
            </Link>
          ) : null}
        </div>
      ) : null}
      <button
        type="submit"
        disabled={submitting}
        className={`${buttonClass("primary")} mt-3 w-full sm:w-auto`}
      >
        {submitting ? "Posting…" : "Post comment"}
      </button>
    </form>
  );
}

/**
 * Outer reader: reads the route id and mounts a fresh detail view for each
 * notice so state never leaks between pages.
 */
export function TopicView() {
  const params = useParams<{ id: string }>();
  const rawId = params?.id;
  const id = Array.isArray(rawId) ? (rawId[0] ?? "") : (rawId ?? "");

  if (!id) {
    return (
      <div className={PAGE_PAD}>
        <ErrorPanel
          title="That notice link doesn’t look right."
          message="We couldn’t read the notice reference. Head back to the forum and pick a notice from the board."
        />
      </div>
    );
  }

  return <TopicDetail key={id} id={id} />;
}

/**
 * Auth gate for a notice: the API is signed-in only, so while the session is
 * loading we show the skeleton, and signed-out readers get a sign-in prompt
 * without any request being made. The detail body is keyed by user so one
 * reader's state never leaks into another's session.
 */
function TopicDetail({ id }: { id: string }) {
  const { user, loading: authLoading } = useAuth();
  const currentPath = useCurrentPath(`/forum/${encodeURIComponent(id)}`);

  if (authLoading) {
    return (
      <div className={PAGE_PAD}>
        <DetailSkeleton />
      </div>
    );
  }

  if (!user) {
    return (
      <div className={PAGE_PAD}>
        <div className="mx-auto max-w-2xl space-y-4">
          <SignInNotice
            next={currentPath}
            headingLevel="h1"
            stamp="Press pass required"
            title="Sign in to read this notice"
            message="Event notices on the Chronicle’s forum are for signed-in readers. Sign in and you’ll come straight back to this notice, ready to react and join the comments."
          />
          <Link href="/" className={buttonClass("outline")}>
            Front page
          </Link>
        </div>
      </div>
    );
  }

  return <TopicDetailBody key={user.id} id={id} userId={user.id} />;
}

function TopicDetailBody({ id, userId }: { id: string; userId: string }) {
  const router = useRouter();
  const { clearSession } = useAuth();

  const [state, setState] = useState<DetailState>(INITIAL_STATE);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    getTopic(id, controller.signal).then(
      (response) => {
        if (!active) return;
        setState({
          status: "ready",
          topic: response.topic,
          comments: response.comments,
          error: null,
          loadedAt: Date.now(),
          staleError: null,
          refreshing: false,
        });
      },
      (caught: unknown) => {
        if (!active || isAbortError(caught)) return;
        const apiError = toApiError(caught);
        if (apiError.status === 401) {
          // Session expired while reading: switch to the sign-in prompt
          // rather than showing an error panel.
          clearSession();
          return;
        }
        setState((previous) =>
          previous.status === "ready" && previous.topic
            ? { ...previous, refreshing: false, staleError: apiError }
            : {
                ...previous,
                status: "error",
                error: apiError,
                refreshing: false,
              },
        );
      },
    );

    return () => {
      active = false;
      controller.abort();
    };
  }, [id, version, clearSession]);

  // The comment count links here with #comments, but the section only exists
  // once the notice has loaded, so honour the fragment when it appears.
  useEffect(() => {
    if (state.status !== "ready") return;
    if (window.location.hash !== "#comments") return;
    document.getElementById("comments")?.scrollIntoView();
  }, [state.status]);

  const handleRetry = () => {
    setState({ ...INITIAL_STATE, status: "loading" });
    setVersion((value) => value + 1);
  };

  const handleRefresh = () => {
    setState((previous) => ({
      ...previous,
      refreshing: true,
      staleError: null,
    }));
    setVersion((value) => value + 1);
  };

  const handleReactionsChange = useCallback(
    (reactions: ReactionSummary[]) => {
      setState((previous) =>
        previous.topic
          ? { ...previous, topic: applyReactions(previous.topic, reactions) }
          : previous,
      );
    },
    [],
  );

  const handleCommentPosted = useCallback((comment: Comment) => {
    setState((previous) => {
      if (!previous.topic) return previous;
      if (previous.comments.some((item) => item.id === comment.id)) {
        return previous;
      }
      return {
        ...previous,
        comments: [...previous.comments, comment],
        topic: {
          ...previous.topic,
          comment_count: previous.topic.comment_count + 1,
        },
      };
    });
  }, []);

  const handleCommentDeleted = useCallback((commentId: string) => {
    setState((previous) => {
      if (!previous.topic) return previous;
      if (!previous.comments.some((item) => item.id === commentId)) {
        return previous;
      }
      return {
        ...previous,
        comments: previous.comments.filter((item) => item.id !== commentId),
        topic: {
          ...previous.topic,
          comment_count: Math.max(0, previous.topic.comment_count - 1),
        },
      };
    });
  }, []);

  const handleRsvpChange = useCallback((rsvp: RsvpSummary) => {
    setState((previous) =>
      previous.topic ? { ...previous, topic: { ...previous.topic, rsvp } } : previous,
    );
  }, []);

  const handleSaveChange = useCallback(
    (next: { saved: boolean; save_count: number }) => {
      setState((previous) =>
        previous.topic
          ? {
              ...previous,
              topic: {
                ...previous.topic,
                saved_by_me: next.saved,
                save_count: next.save_count,
              },
            }
          : previous,
      );
    },
    [],
  );

  const handleCheckedIn = useCallback((alreadyCheckedIn: boolean) => {
    setState((previous) =>
      previous.topic
        ? {
            ...previous,
            topic: {
              ...previous.topic,
              checked_in: true,
              checkin_count:
                alreadyCheckedIn || previous.topic.checked_in
                  ? previous.topic.checkin_count
                  : previous.topic.checkin_count + 1,
            },
          }
        : previous,
    );
  }, []);

  const handleFeedbackSaved = useCallback(
    (next: {
      my_feedback: NonNullable<Topic["my_feedback"]>;
      feedback_summary: Topic["feedback_summary"];
    }) => {
      setState((previous) =>
        previous.topic
          ? {
              ...previous,
              topic: {
                ...previous.topic,
                my_feedback: next.my_feedback,
                feedback_summary: next.feedback_summary,
              },
            }
          : previous,
      );
    },
    [],
  );

  const handleTopicChange = useCallback((updated: Topic) => {
    setState((previous) => ({ ...previous, topic: updated }));
  }, []);

  const handleDeleted = useCallback(() => {
    router.push("/forum");
  }, [router]);

  const handleRefreshNeeded = handleRefresh;
  const handleUnauthorized = clearSession;

  if (state.status === "loading") {
    return (
      <div className={PAGE_PAD}>
        <DetailSkeleton />
      </div>
    );
  }

  if (state.status === "error" || !state.topic) {
    const apiError = state.error;
    const nextPath = `/forum/${encodeURIComponent(id)}`;

    if (apiError?.status === 404) {
      return (
        <div className={PAGE_PAD}>
          <div className="mx-auto max-w-2xl">
            <EmptyPanel
              stamp="Not on file"
              tilt="left"
              title="This notice isn’t on the board."
            >
              <p>
                It may have been taken down by its author, or the link may have
                a typo in it. The rest of the noticeboard is still there.
              </p>
              <div className="flex flex-wrap gap-3 pt-1">
                <Link href="/forum" className={buttonClass("primary")}>
                  Back to the forum
                </Link>
                <Link href="/" className={buttonClass("outline")}>
                  Front page
                </Link>
              </div>
            </EmptyPanel>
          </div>
        </div>
      );
    }

    if (apiError?.status === 403) {
      return (
        <div className={PAGE_PAD}>
          <div className="mx-auto max-w-2xl">
            <PermissionPanel
              stamp="Sealed"
              title="This notice isn’t public."
            >
              <p>
                This notice is restricted to certain readers. If you think you
                should be able to see it, check that you’re signed in with the
                right account.
              </p>
              <div className="flex flex-wrap gap-3 pt-1">
                <Link href={signInPath(nextPath)} className={buttonClass("primary")}>
                  Sign in
                </Link>
                <Link href="/forum" className={buttonClass("outline")}>
                  Back to the forum
                </Link>
              </div>
            </PermissionPanel>
          </div>
        </div>
      );
    }

    return (
      <div className={PAGE_PAD}>
        <div className="mx-auto max-w-2xl space-y-4">
          <ErrorPanel
            title="We couldn’t fetch this notice."
            message={
              apiError?.message ??
              "Something went wrong while loading the notice. Try again in a moment."
            }
            code={apiError?.code}
            onRetry={handleRetry}
          />
          <Link href="/forum" className={buttonClass("outline")}>
            Back to the forum
          </Link>
        </div>
      </div>
    );
  }

  const { topic, comments } = state;
  const isOwnTopic = userId !== null && userId === topic.author.id;
  const commentCount = Math.max(topic.comment_count, comments.length);
  const lat = topic.location.lat;
  const lng = topic.location.lng;
  const osmUrl = `https://www.openstreetmap.org/?mlat=${lat.toFixed(6)}&mlon=${lng.toFixed(6)}#map=17/${lat.toFixed(6)}/${lng.toFixed(6)}`;
  const status = topic.status ?? "published";
  const timing = getEventTiming(
    topic.starts_at,
    topic.ends_at,
    topic.all_day,
    topic.timezone,
  );
  const societyRef = topic.society_ref ?? null;
  const canManage =
    (topic.permissions?.can_edit ?? false) ||
    (topic.permissions?.can_delete ?? false);

  return (
    <div className={PAGE_PAD}>
      <article aria-labelledby="topic-headline">
        <Link
          href="/forum"
          className={`${LINK_UNDERLINE} inline-flex min-h-11 items-center text-sm font-bold`}
        >
          <span aria-hidden="true" className="mr-1.5">
            ←
          </span>
          All notices
        </Link>

        <header className="mt-4 border-2 border-ink bg-newsprint-dim/35 p-5 sm:p-8">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            {societyRef ? (
              <Link
                href={`/societies/${encodeURIComponent(societyRef.slug)}`}
                className={`font-body text-xs font-bold uppercase tracking-[0.2em] text-stamp ${LINK_UNDERLINE}`}
              >
                {societyRef.name}
              </Link>
            ) : (
              <p className="font-body text-xs font-bold uppercase tracking-[0.2em] text-stamp">
                {topic.society}
              </p>
            )}
            {societyRef?.verified ? <VerifiedSeal /> : null}
            <span aria-hidden="true" className="text-faded">
              /
            </span>
            <time
              dateTime={topic.created_at}
              className="font-body text-xs font-bold uppercase tracking-[0.12em] text-faded"
            >
              Filed {formatDateTime(topic.created_at)}
            </time>
            <TopicStatusStamp status={status} size="sm" tilt="right" />
            {topic.series ? (
              <Stamp tone="faded" size="sm">
                Series · part {topic.series.index + 1}
              </Stamp>
            ) : null}
          </div>

          {topic.cohosts && topic.cohosts.length > 0 ? (
            <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
              <span className="font-body text-[0.68rem] font-bold uppercase tracking-[0.16em] text-faded">
                Co-hosted with
              </span>
              {topic.cohosts.map((ref, index) => (
                <span key={ref.id} className="inline-flex items-center gap-1">
                  {index > 0 ? (
                    <span aria-hidden="true" className="text-faded">
                      ,
                    </span>
                  ) : null}
                  <Link
                    href={`/societies/${encodeURIComponent(ref.slug)}`}
                    className={`font-bold ${LINK_UNDERLINE}`}
                  >
                    {ref.name}
                  </Link>
                  {ref.verified ? <VerifiedSeal /> : null}
                </span>
              ))}
            </p>
          ) : null}

          <div className="mt-6 flex items-start gap-5">
            <EventDateBlock
              startsAt={topic.starts_at}
              endsAt={topic.ends_at}
              allDay={topic.all_day}
              timeZone={topic.timezone}
            />
            <div className="min-w-0 flex-1">
              <h1
                id="topic-headline"
                className="break-words font-headline text-[2.15rem] font-black leading-[0.98] tracking-[-0.015em] text-balance sm:text-5xl lg:text-[3.4rem]"
              >
                {topic.event_name}
              </h1>
              {timing.valid ? (
                <p className="mt-3 text-[1.02rem] leading-snug">
                  <span className="font-bold">{timing.dateLabel}</span>
                  <span className="text-faded"> · {timing.timeLabel}</span>
                  {!topic.all_day ? (
                    <span className="mt-0.5 block text-sm text-faded">
                      Times shown in {timeZoneLabel(topic.timezone)}
                    </span>
                  ) : null}
                </p>
              ) : null}
            </div>
          </div>

          <div className="mt-7 flex flex-wrap items-center gap-x-4 gap-y-3 text-sm">
            <Avatar
              src={topic.author.avatar_url}
              name={topic.author.display_name}
              size="md"
            />
            <span>
              By{" "}
              <strong className="font-bold">{topic.author.display_name}</strong>
            </span>
            {topic.author.is_verified ? <VerifiedSeal /> : null}
            <div className="ml-auto">
              <SaveButton
                topicId={topic.id}
                saved={topic.saved_by_me}
                saveCount={topic.save_count}
                signedIn
                nextPath={`/forum/${encodeURIComponent(topic.id)}`}
                size="sm"
                onChange={handleSaveChange}
                onUnauthorized={handleUnauthorized}
              />
            </div>
          </div>
        </header>

        <EventGallery
          eventName={topic.event_name}
          coverImageUrl={topic.cover_image_url}
          media={topic.media}
        />

        {status === "cancelled" ? (
          <div
            role="status"
            className="mt-5 border-2 border-stamp px-4 py-3"
          >
            <Stamp tone="red" size="sm" tilt="left">
              Cancelled
            </Stamp>
            <p className="mt-2 font-headline text-lg font-extrabold leading-snug text-stamp">
              This event has been called off.
            </p>
            {topic.cancelled_reason ? (
              <p className="mt-1 whitespace-pre-line break-words text-sm leading-relaxed text-ink/90">
                {topic.cancelled_reason}
              </p>
            ) : (
              <p className="mt-1 text-sm leading-relaxed text-ink/90">
                The organizer hasn’t left a reason.
              </p>
            )}
          </div>
        ) : null}

        {status === "completed" ? (
          <div className="mt-5 flex flex-wrap items-center gap-3 border-2 border-ink px-4 py-3">
            <Stamp tone="ink" size="sm">
              Completed
            </Stamp>
            <p className="text-sm leading-snug">
              This event has taken place and moved to the archive.
            </p>
          </div>
        ) : null}

        {status === "draft" ? (
          <div className="mt-5 flex flex-wrap items-center gap-3 border-2 border-ink border-dashed px-4 py-3">
            <Stamp tone="faded" size="sm">
              Draft
            </Stamp>
            <p className="text-sm leading-snug">
              Only you can see this draft. Publish it from the organizer desk
              below when the details are settled.
            </p>
          </div>
        ) : null}

        {topic.rescheduled_from ? (
          <div className="mt-5 border-l-4 border-stamp bg-newsprint-dim px-4 py-3">
            <Stamp tone="red" size="sm" tilt="left">
              Rescheduled
            </Stamp>
            <p className="mt-2 text-sm leading-snug">
              This event moved. It was originally set for{" "}
              <strong className="font-bold">
                {formatZonedDateTime(
                  topic.rescheduled_from,
                  topic.timezone,
                )}
              </strong>
              .
            </p>
          </div>
        ) : null}

        {topic.pinned_update ? (
          <div className="mt-5 border-2 border-ink bg-newsprint-dim px-4 py-3">
            <Stamp tone="ink" size="sm">
              Pinned update
            </Stamp>
            <p className="mt-2 whitespace-pre-line break-words leading-relaxed text-ink/95">
              {topic.pinned_update}
            </p>
          </div>
        ) : null}

        <div className="pt-5">
          {state.staleError ? (
            <div className="mb-6">
              <StaleNotice
                loadedAt={state.loadedAt}
                onRetry={handleRefresh}
                refreshing={state.refreshing}
                message="Couldn’t refresh this notice."
              />
            </div>
          ) : null}

          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,19rem)] lg:gap-10">
            <div className="min-w-0">
              <div className="border-2 border-ink bg-newsprint-dim/20 p-5 whitespace-pre-line break-words text-lg leading-[1.75] text-ink/95 sm:p-7">
                {topic.description}
              </div>

              <RsvpPanel
                topic={topic}
                signedIn
                nextPath={`/forum/${encodeURIComponent(topic.id)}`}
                onRsvpChange={handleRsvpChange}
                onRefreshNeeded={handleRefreshNeeded}
                onUnauthorized={handleUnauthorized}
              />

              <CheckinPanel
                topic={topic}
                onCheckedIn={handleCheckedIn}
                onUnauthorized={handleUnauthorized}
              />

              <FeedbackPanel
                topic={topic}
                onSaved={handleFeedbackSaved}
                onUnauthorized={handleUnauthorized}
              />

              {canManage ? (
                <OrganizerPanel
                  topic={topic}
                  onTopicChange={handleTopicChange}
                  onDeleted={handleDeleted}
                  onUnauthorized={handleUnauthorized}
                />
              ) : null}

              {topic.permissions?.can_view_attendees ? (
                <AttendeeList
                  topicId={topic.id}
                  onUnauthorized={handleUnauthorized}
                />
              ) : null}

              <section
                aria-labelledby="reactions-heading"
                className="mt-8 border-t-2 border-ink pt-5"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <h2
                    id="reactions-heading"
                    className="font-headline text-2xl font-extrabold leading-tight"
                  >
                    Reactions
                  </h2>
                  <p className="text-sm text-faded">
                    {pluralize(topic.reaction_count, "reaction")} so far
                  </p>
                </div>
                <div className="mt-4">
                  <ReactionBar
                    variant="full"
                    topicId={topic.id}
                    reactions={topic.reactions}
                    myReactions={topic.my_reactions}
                    signedIn
                    authLoading={false}
                    nextPath={`/forum/${topic.id}`}
                    onChange={handleReactionsChange}
                  />
                </div>
              </section>

              {!canManage && isOwnTopic ? (
                <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-ink/40 pt-4">
                  <p className="text-sm text-faded">
                    You filed this notice.
                  </p>
                  <DeleteControl
                    label="Delete this notice"
                    confirmLabel="Confirm delete"
                    cancelLabel="Keep notice"
                    question="Remove this notice for everyone?"
                    busyLabel="Deleting…"
                    onDelete={async () => {
                      await deleteTopic(topic.id);
                      router.push("/forum");
                    }}
                  />
                </div>
              ) : null}

              <section
                id="comments"
                aria-labelledby="comments-heading"
                className="mt-8 scroll-mt-6 border-t-2 border-ink pt-5"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <h2
                    id="comments-heading"
                    className="font-headline text-2xl font-extrabold leading-tight"
                  >
                    Comments
                  </h2>
                  <p className="text-sm text-faded">
                    {pluralize(commentCount, "comment")}
                  </p>
                </div>

                <CommentComposer
                  topicId={topic.id}
                  onPosted={handleCommentPosted}
                />

                {comments.length === 0 ? (
                  <p className="mt-5 border-t border-ink/30 pt-4 text-sm italic text-faded">
                    No comments yet. Be the first to add a note.
                  </p>
                ) : (
                  <ol className="mt-5 space-y-4">
                    {comments.map((comment) => {
                      const ownComment =
                        userId !== null && userId === comment.author.id;
                      return (
                        <li
                          key={comment.id}
                          className="border-2 border-ink bg-newsprint-dim/25 p-4 sm:p-5"
                        >
                          <article aria-label={`Comment by ${comment.author.display_name}`}>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
                              <Avatar
                                src={comment.author.avatar_url}
                                name={comment.author.display_name}
                                size="sm"
                              />
                              <span className="font-bold">
                                {comment.author.display_name}
                              </span>
                              {comment.author.is_verified ? (
                                <VerifiedSeal />
                              ) : null}
                              <time
                                dateTime={comment.created_at}
                                className="text-faded"
                              >
                                {formatDateTime(comment.created_at)}
                              </time>
                              {ownComment ? (
                                <DeleteControl
                                  className="ml-auto"
                                  label="Delete"
                                  confirmLabel="Confirm"
                                  cancelLabel="Keep"
                                  question="Delete this comment?"
                                  busyLabel="Deleting…"
                                  onDelete={async () => {
                                    await deleteComment(comment.id);
                                    handleCommentDeleted(comment.id);
                                  }}
                                />
                              ) : null}
                            </div>
                            <p className="mt-2 whitespace-pre-line break-words leading-relaxed text-ink/95">
                              {comment.body}
                            </p>
                          </article>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </section>
            </div>

            <aside
              aria-labelledby="particulars-heading"
              className="min-w-0 border-2 border-ink bg-newsprint-dim/35 p-5 sm:p-6"
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink/40 pb-3">
                  <h2
                    id="particulars-heading"
                    className="font-headline text-xl font-extrabold leading-tight"
                  >
                    The particulars
                  </h2>
                  <Stamp tone="ink" size="sm">
                    Filed
                  </Stamp>
                </div>

                <dl className="mt-4 space-y-4">
                  <div>
                    <dt className={FACT_LABEL}>When</dt>
                    <dd className="mt-0.5 break-words leading-snug">
                      {timing.valid ? (
                        <>
                          <span className="block font-bold">
                            {timing.dateLabel}
                          </span>
                          <span className="block text-faded">
                            {timing.timeLabel}
                          </span>
                          {!topic.all_day ? (
                            <span className="mt-0.5 block text-sm text-faded">
                              {timeZoneLabel(topic.timezone)}
                            </span>
                          ) : null}
                        </>
                      ) : (
                        "Date to be confirmed"
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className={FACT_LABEL}>Status</dt>
                    <dd className="mt-0.5 flex flex-wrap items-center gap-2 leading-snug">
                      {status === "published" ? (
                        "Published"
                      ) : (
                        <TopicStatusStamp status={status} size="sm" />
                      )}
                      {topic.capacity !== null && topic.capacity !== undefined ? (
                        <span className="text-sm text-faded">
                          {topic.capacity === 1
                            ? "1 place"
                            : `${topic.capacity} places`}
                          {topic.waitlist_enabled ? " · waitlist" : ""}
                        </span>
                      ) : null}
                    </dd>
                  </div>
                  <div>
                    <dt className={FACT_LABEL}>Host</dt>
                    <dd className="mt-0.5 break-words leading-snug">
                      {topic.host}
                    </dd>
                  </div>
                  <div>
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
                  <div>
                    <dt className={FACT_LABEL}>Venue</dt>
                    <dd className="mt-0.5 break-words leading-snug">
                      {topic.location.name}
                      <Link
                        href={`/campus-map?event=${topic.id}`}
                        className={`${LINK_UNDERLINE} mt-1 flex min-h-11 items-center text-sm font-bold`}
                      >
                        Open venue on campus map
                      </Link>
                    </dd>
                  </div>
                  <div>
                    <dt className={FACT_LABEL}>Pin</dt>
                    <dd className="mt-0.5 tabular-nums leading-snug">
                      {formatCoordinates(lat, lng)}
                    </dd>
                    <a
                      href={osmUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`${LINK_UNDERLINE} mt-1 inline-flex min-h-11 items-center text-sm font-bold`}
                    >
                      View pin on OpenStreetMap
                      <span aria-hidden="true" className="ml-1">
                        ↗
                      </span>
                      <span className="sr-only">(opens in a new tab)</span>
                    </a>
                  </div>
                  <div>
                    <dt className={FACT_LABEL}>Filed</dt>
                    <dd className="mt-0.5 leading-snug">
                      <time dateTime={topic.created_at}>
                        {formatDateTime(topic.created_at)}
                      </time>
                    </dd>
                  </div>
                  <div className="grid grid-cols-2 gap-4 border-t border-ink/40 pt-3">
                    <div>
                      <dt className={FACT_LABEL}>Reactions</dt>
                      <dd className="mt-0.5 font-headline text-xl font-extrabold tabular-nums leading-none">
                        {topic.reaction_count}
                      </dd>
                    </div>
                    <div>
                      <dt className={FACT_LABEL}>Comments</dt>
                      <dd className="mt-0.5 font-headline text-xl font-extrabold tabular-nums leading-none">
                        {commentCount}
                      </dd>
                    </div>
                  </div>
                  {topic.rsvp ? (
                    <div className="grid grid-cols-3 gap-3 border-t border-ink/40 pt-3">
                      <div>
                        <dt className={FACT_LABEL}>Going</dt>
                        <dd className="mt-0.5 font-headline text-xl font-extrabold tabular-nums leading-none">
                          {topic.rsvp.going_count}
                        </dd>
                      </div>
                      <div>
                        <dt className={FACT_LABEL}>Interested</dt>
                        <dd className="mt-0.5 font-headline text-xl font-extrabold tabular-nums leading-none">
                          {topic.rsvp.interested_count}
                        </dd>
                      </div>
                      <div>
                        <dt className={FACT_LABEL}>Waitlist</dt>
                        <dd className="mt-0.5 font-headline text-xl font-extrabold tabular-nums leading-none">
                          {topic.rsvp.waitlisted_count}
                        </dd>
                      </div>
                    </div>
                  ) : null}
                </dl>

                <div className="mt-5 border-t border-ink/40 pt-4">
                  <p className={`${FACT_LABEL} mb-2`}>Calendar</p>
                  <CalendarDownload topicId={topic.id} />
                </div>
              </div>
            </aside>
          </div>
        </div>
      </article>
    </div>
  );
}

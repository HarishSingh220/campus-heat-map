"use client";

import Link from "next/link";
import { useState } from "react";

import { InlineAlert } from "@/components/Feedback";
import { addReaction, removeReaction, toApiError } from "@/lib/api";
import { ALLOWED_REACTIONS, reactionLabel } from "@/lib/constants";
import { signInPath } from "@/lib/format";
import type { ReactionSummary } from "@/lib/types";

interface ReactionBarProps {
  topicId: string;
  reactions: ReactionSummary[];
  myReactions: string[];
  signedIn: boolean;
  authLoading: boolean;
  nextPath: string;
  onChange: (reactions: ReactionSummary[]) => void;
  variant?: "compact" | "full";
}

/**
 * Reaction controls. The full bar (topic page) shows all eight emoji; the
 * compact bar (cards) shows current chips and an optional palette for
 * signed-in readers.
 */
export function ReactionBar({
  topicId,
  reactions,
  myReactions,
  signedIn,
  authLoading,
  nextPath,
  onChange,
  variant = "full",
}: ReactionBarProps) {
  const [busyEmoji, setBusyEmoji] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);

  const activeSet = new Set<string>(myReactions);
  for (const summary of reactions) {
    if (summary.reacted_by_me) activeSet.add(summary.emoji);
  }
  const countFor = (emoji: string) =>
    reactions.find((summary) => summary.emoji === emoji)?.count ?? 0;

  const toggle = async (emoji: string) => {
    if (busyEmoji || authLoading || !signedIn) return;
    const currentlyActive = activeSet.has(emoji);
    setBusyEmoji(emoji);
    setError(null);
    try {
      const next = currentlyActive
        ? await removeReaction(topicId, emoji)
        : await addReaction(topicId, emoji);
      onChange(next);
      setPaletteOpen(false);
    } catch (caught) {
      const apiError = toApiError(caught);
      setError(
        apiError.status === 401
          ? "Your session has expired. Sign in again to save reactions."
          : apiError.message,
      );
    } finally {
      setBusyEmoji(null);
    }
  };

  const interactive = signedIn && !authLoading;
  const pendingIds = ALLOWED_REACTIONS.filter(
    (emoji) => !activeSet.has(emoji),
  );

  if (variant === "compact") {
    const chips = reactions.filter(
      (summary) =>
        summary.count > 0 ||
        summary.reacted_by_me ||
        activeSet.has(summary.emoji),
    );

    return (
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {chips.map((summary) => {
            const active = activeSet.has(summary.emoji);
            const busy = busyEmoji === summary.emoji;
            const label = reactionLabel(summary.emoji);
            if (interactive) {
              return (
                <button
                  key={summary.emoji}
                  type="button"
                  onClick={() => toggle(summary.emoji)}
                  disabled={busyEmoji !== null}
                  aria-pressed={active}
                  aria-label={`${active ? "Remove" : "Add"} ${label} reaction, ${summary.count} so far`}
                  className={`reaction-chip ${active ? "reaction-chip--active" : ""} ${
                    busy ? "reaction-chip--busy" : ""
                  }`}
                >
                  <span aria-hidden="true" className="reaction-emoji">
                    {summary.emoji}
                  </span>
                  <span aria-hidden="true" className="reaction-count">
                    {summary.count}
                  </span>
                </button>
              );
            }
            return (
              <span
                key={summary.emoji}
                className="reaction-chip reaction-chip--static"
                title={`${label} reaction`}
              >
                <span aria-hidden="true" className="reaction-emoji">
                  {summary.emoji}
                </span>
                <span className="sr-only">{label} reaction:</span>
                <span aria-hidden="true" className="reaction-count">
                  {summary.count}
                </span>
              </span>
            );
          })}

          {interactive && pendingIds.length > 0 ? (
            <button
              type="button"
              onClick={() => setPaletteOpen((open) => !open)}
              aria-expanded={paletteOpen}
              aria-label={
                paletteOpen ? "Close reaction picker" : "Add a reaction"
              }
              className="reaction-add"
            >
              {paletteOpen ? "Close" : "+ React"}
            </button>
          ) : null}
        </div>

        {chips.length === 0 && !signedIn && !authLoading ? (
          <p className="text-sm italic text-faded">No reactions yet.</p>
        ) : null}
        {chips.length === 0 && authLoading ? (
          <p className="text-sm italic text-faded">Checking your account…</p>
        ) : null}

        {interactive && paletteOpen ? (
          <div
            role="group"
            aria-label="Choose a reaction"
            className="flex flex-wrap gap-1.5 border border-ink/40 p-1.5"
          >
            {pendingIds.map((emoji) => {
              const busy = busyEmoji === emoji;
              return (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => toggle(emoji)}
                  disabled={busyEmoji !== null}
                  aria-label={`React with ${reactionLabel(emoji)}`}
                  title={reactionLabel(emoji)}
                  className={`reaction-chip ${busy ? "reaction-chip--busy" : ""}`}
                >
                  <span aria-hidden="true" className="reaction-emoji">
                    {emoji}
                  </span>
                </button>
              );
            })}
          </div>
        ) : null}

        {error ? <InlineAlert>{error}</InlineAlert> : null}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div role="group" aria-label="Reactions" className="flex flex-wrap gap-2">
        {ALLOWED_REACTIONS.map((emoji) => {
          const count = countFor(emoji);
          const active = activeSet.has(emoji);
          const busy = busyEmoji === emoji;
          const label = reactionLabel(emoji);
          return (
            <button
              key={emoji}
              type="button"
              onClick={() => toggle(emoji)}
              disabled={!interactive || busyEmoji !== null}
              aria-pressed={interactive ? active : undefined}
              aria-label={
                interactive
                  ? `${active ? "Remove" : "Add"} ${label} reaction${
                      count > 0 ? `, ${count} so far` : ""
                    }`
                  : `${label} reaction, ${count} so far`
              }
              title={!interactive ? "Sign in to react" : undefined}
              className={`reaction-chip ${active ? "reaction-chip--active" : ""} ${
                busy ? "reaction-chip--busy" : ""
              }`}
            >
              <span aria-hidden="true" className="reaction-emoji">
                {emoji}
              </span>
              {count > 0 ? (
                <span aria-hidden="true" className="reaction-count">
                  {count}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {authLoading ? (
        <p className="text-sm italic text-faded">Checking your account…</p>
      ) : null}

      {!authLoading && !signedIn ? (
        <p className="text-sm leading-relaxed text-faded">
          Reactions are reserved for signed-in readers.{" "}
          <Link
            href={signInPath(nextPath)}
            className="link-underline font-bold text-ink"
          >
            Sign in to react
          </Link>
          .
        </p>
      ) : null}

      {error ? <InlineAlert>{error}</InlineAlert> : null}
    </div>
  );
}

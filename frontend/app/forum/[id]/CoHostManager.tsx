"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";

import { InlineAlert } from "@/components/Feedback";
import { Stamp } from "@/components/Stamp";
import { addCohost, removeCohost, toApiError } from "@/lib/api";
import { buttonClass, FIELD_HINT, FIELD_INPUT, FIELD_LABEL, LINK_UNDERLINE } from "@/lib/styles";
import type { Topic } from "@/lib/types";

const MAX_COHOSTS = 5;

interface CoHostManagerProps {
  topic: Topic;
  onTopicChange: (topic: Topic) => void;
  onUnauthorized: () => void;
}

/** Organizer-only co-host controls for society events. */
export function CoHostManager({
  topic,
  onTopicChange,
  onUnauthorized,
}: CoHostManagerProps) {
  const [slug, setSlug] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Only society-hosted events can have co-hosts.
  if (!topic.society_ref) return null;

  const cohosts = topic.cohosts;
  const atLimit = cohosts.length >= MAX_COHOSTS;

  const handleAdd = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const target = slug.trim().replace(/^\/+|\/+$/g, "");
    if (target.length === 0) {
      setError("Enter the society’s page slug (for example, chess-club).");
      setNotice(null);
      return;
    }
    setBusy("add");
    setError(null);
    setNotice(null);
    try {
      const next = await addCohost(topic.id, target);
      onTopicChange({ ...topic, cohosts: next });
      setSlug("");
      setNotice("Co-host added.");
    } catch (caught) {
      const apiError = toApiError(caught);
      if (apiError.status === 401) {
        onUnauthorized();
        setError("Your session has expired. Sign in again to manage co-hosts.");
      } else {
        setError(apiError.message);
      }
    } finally {
      setBusy(null);
    }
  };

  const handleRemove = async (targetSlug: string, name: string) => {
    if (busy) return;
    setBusy(`remove:${targetSlug}`);
    setError(null);
    setNotice(null);
    try {
      const next = await removeCohost(topic.id, targetSlug);
      onTopicChange({ ...topic, cohosts: next });
      setNotice(`${name} removed as co-host.`);
    } catch (caught) {
      const apiError = toApiError(caught);
      if (apiError.status === 401) {
        onUnauthorized();
        setError("Your session has expired. Sign in again to manage co-hosts.");
      } else {
        setError(apiError.message);
      }
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mt-5 border-t border-ink/40 pt-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="font-headline text-lg font-extrabold leading-tight">
          Co-hosts
        </h3>
        <span className="text-xs tabular-nums text-faded">
          {cohosts.length} / {MAX_COHOSTS} added
        </span>
      </div>
      <p className={`${FIELD_HINT} mt-1`}>
        Co-host societies appear on the notice and can help edit the event.
        Only the primary host’s officers can change co-hosts.
      </p>

      {cohosts.length > 0 ? (
        <ul className="mt-3 flex flex-wrap gap-2">
          {cohosts.map((ref) => (
            <li
              key={ref.id}
              className="inline-flex items-center gap-2 border-2 border-ink bg-newsprint-dim px-2 py-1"
            >
              <Link
                href={`/societies/${encodeURIComponent(ref.slug)}`}
                className={`text-sm font-bold ${LINK_UNDERLINE}`}
              >
                {ref.name}
              </Link>
              <button
                type="button"
                onClick={() => handleRemove(ref.slug, ref.name)}
                disabled={busy !== null}
                aria-label={`Remove ${ref.name} as co-host`}
                className="inline-flex min-h-8 min-w-8 items-center justify-center border border-ink/60 px-1 text-sm font-bold leading-none text-stamp hover:bg-stamp hover:text-newsprint disabled:opacity-50"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm italic text-faded">No co-hosts yet.</p>
      )}

      {topic.cohosts.length > 0 ? (
        <p className="mt-2">
          <Stamp tone="faded" size="sm">
            Co-hosted
          </Stamp>
        </p>
      ) : null}

      {!atLimit ? (
        <form onSubmit={handleAdd} noValidate className="mt-3">
          <label htmlFor="cohost-slug" className={FIELD_LABEL}>
            Add a society co-host
          </label>
          <div className="mt-1 flex flex-wrap items-start gap-2">
            <input
              id="cohost-slug"
              name="cohost-slug"
              type="text"
              value={slug}
              onChange={(event) => {
                setSlug(event.target.value);
                if (error) setError(null);
              }}
              disabled={busy !== null}
              placeholder="e.g. chess-club"
              autoComplete="off"
              spellCheck={false}
              className={`${FIELD_INPUT} min-w-0 flex-1 basis-48`}
            />
            <button
              type="submit"
              disabled={busy !== null}
              className={buttonClass("outline", { size: "sm" })}
            >
              {busy === "add" ? "Adding…" : "Add co-host"}
            </button>
          </div>
          <p className={FIELD_HINT}>
            Use the society’s slug from its page address.
          </p>
        </form>
      ) : (
        <p className={`${FIELD_HINT} mt-2`}>
          This event has reached the limit of {MAX_COHOSTS} co-hosts.
        </p>
      )}

      <p
        role="status"
        aria-live="polite"
        className="mt-2 text-sm font-bold text-ink"
      >
        {notice ?? ""}
      </p>
      {error ? <InlineAlert className="mt-2">{error}</InlineAlert> : null}
    </div>
  );
}

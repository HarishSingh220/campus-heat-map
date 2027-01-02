"use client";

import Link from "next/link";
import { useState, type MouseEvent } from "react";

import { setEventSave, toApiError } from "@/lib/api";
import { signInPath } from "@/lib/format";
import { buttonClass } from "@/lib/styles";

interface SaveButtonProps {
  topicId: string;
  saved: boolean;
  saveCount: number;
  signedIn: boolean;
  nextPath: string;
  size?: "sm" | "md";
  className?: string;
  onChange?: (next: { saved: boolean; save_count: number }) => void;
  onUnauthorized?: () => void;
}

/**
 * Bookmark toggle for an event notice. Signed-out readers get a link to
 * sign in instead of a dead button.
 */
export function SaveButton({
  topicId,
  saved,
  saveCount,
  signedIn,
  nextPath,
  size = "md",
  className = "",
  onChange,
  onUnauthorized,
}: SaveButtonProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const countLabel = saveCount > 0 ? ` (${saveCount})` : "";

  if (!signedIn) {
    return (
      <Link
        href={signInPath(nextPath)}
        aria-label={`Sign in to save this event${saveCount > 0 ? `, saved by ${saveCount} ${saveCount === 1 ? "reader" : "readers"}` : ""}`}
        className={`${buttonClass("outline", { size })} ${className}`}
      >
        <span aria-hidden="true">☆</span>
        Save
        <span className="tabular-nums">{countLabel}</span>
      </Link>
    );
  }

  const handleClick = async (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await setEventSave(topicId, !saved);
      onChange?.(result);
    } catch (caught) {
      const apiError = toApiError(caught);
      if (apiError.status === 401) {
        onUnauthorized?.();
        setError("Your session has expired. Sign in again to save events.");
      } else {
        setError(apiError.message);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`min-w-0 ${className}`}>
      <button
        type="button"
        onClick={handleClick}
        disabled={busy}
        aria-pressed={saved}
        aria-label={
          saved
            ? `Saved. Remove from saved events${saveCount > 0 ? `, saved by ${saveCount} ${saveCount === 1 ? "reader" : "readers"}` : ""}`
            : `Save this event${saveCount > 0 ? `, saved by ${saveCount} ${saveCount === 1 ? "reader" : "readers"}` : ""}`
        }
        className={buttonClass(saved ? "primary" : "outline", { size })}
      >
        <span aria-hidden="true">{saved ? "★" : "☆"}</span>
        {busy ? "Saving…" : saved ? "Saved" : "Save"}
        <span className="tabular-nums">{countLabel}</span>
      </button>
      {error ? (
        <p
          role="alert"
          className="mt-1 border-l-4 border-stamp pl-2 text-sm font-bold leading-snug text-stamp"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}

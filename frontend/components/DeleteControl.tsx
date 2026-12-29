"use client";

import { useState } from "react";

import { toApiError } from "@/lib/api";
import { buttonClass } from "@/lib/styles";

interface DeleteControlProps {
  onDelete: () => Promise<void>;
  label?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  busyLabel?: string;
  question?: string;
  className?: string;
}

/**
 * Two-step delete: the first press arms it, the second confirms. Avoids native
 * confirm dialogs and keeps the destructive action explicit.
 */
export function DeleteControl({
  onDelete,
  label = "Delete",
  confirmLabel = "Confirm delete",
  cancelLabel = "Keep",
  busyLabel = "Deleting…",
  question = "Are you sure?",
  className = "",
}: DeleteControlProps) {
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleConfirm = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await onDelete();
      setArmed(false);
    } catch (caught) {
      setError(toApiError(caught).message);
      setArmed(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      {armed ? (
        <div
          role="group"
          aria-label="Confirm deletion"
          className="flex flex-wrap items-center gap-2"
        >
          <span className="text-sm font-bold text-stamp">{question}</span>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={busy}
            className={buttonClass("dangerSolid", { size: "sm" })}
          >
            {busy ? busyLabel : confirmLabel}
          </button>
          <button
            type="button"
            onClick={() => {
              setArmed(false);
              setError(null);
            }}
            disabled={busy}
            className={buttonClass("outline", { size: "sm" })}
          >
            {cancelLabel}
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => {
            setArmed(true);
            setError(null);
          }}
          className={`${buttonClass("danger", { size: "sm" })} self-start`}
        >
          {label}
        </button>
      )}
      {error ? (
        <p role="alert" className="text-sm font-bold text-stamp">
          {error}
        </p>
      ) : null}
    </div>
  );
}
